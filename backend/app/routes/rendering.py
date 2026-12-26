from pathlib import Path
from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException
from fastapi.responses import FileResponse, PlainTextResponse
from sqlalchemy.orm import Session

from app.database import SessionLocal, get_db
from app.models.models import Caption, Project, RenderJob
from app.schemas.caption import JobStatusResponse
from app.schemas.render import RenderRequest
from app.services.ffmpeg_service import (
    cancel_render_process,
    generate_ass_file,
    render_video_with_captions,
    resolve_dimensions,
)

router = APIRouter(prefix="/api", tags=["Rendering"])
STORAGE_DIR = Path(__file__).resolve().parent.parent.parent / "storage"
PROJECTS_DIR = STORAGE_DIR / "projects"
EXPORTS_DIR = STORAGE_DIR / "exports"
PROJECTS_DIR.mkdir(parents=True, exist_ok=True)
EXPORTS_DIR.mkdir(parents=True, exist_ok=True)


def _format_srt_time(seconds: float) -> str:
    seconds = max(0.0, float(seconds))
    hrs = int(seconds // 3600)
    mins = int((seconds % 3600) // 60)
    secs = int(seconds % 60)
    ms = int(round((seconds - int(seconds)) * 1000))
    if ms >= 1000:
        ms = 999
    return f"{hrs:02d}:{mins:02d}:{secs:02d},{ms:03d}"


def _format_vtt_time(seconds: float) -> str:
    return _format_srt_time(seconds).replace(",", ".")


def run_render_job(job_id: str, project_id: str, payload: RenderRequest):
    db = SessionLocal()
    ass_path = PROJECTS_DIR / f"{job_id}.ass"
    try:
        job = db.query(RenderJob).filter(RenderJob.id == job_id).first()
        project = db.query(Project).filter(Project.id == project_id).first()
        if not job or not project or not project.video_path:
            return

        job.status = "processing"
        job.progress = 2.0
        job.message = "Generating animated subtitle script..."
        db.commit()

        captions = (
            db.query(Caption)
            .filter(Caption.project_id == project_id)
            .order_by(Caption.order_index)
            .all()
        )
        caption_dicts = [
            {
                "text": c.text,
                "start": c.start,
                "end": c.end,
                "words": [
                    {"text": w.text, "start": w.start, "end": w.end} for w in c.words
                ],
            }
            for c in captions
        ]

        if payload.sequence:
            caption_dicts = [c.model_dump() for c in payload.sequence.captions]
        orig_w = project.width or 1920
        orig_h = project.height or 1080
        target_w, target_h = resolve_dimensions(
            orig_w, orig_h, payload.resolution, payload.aspect_ratio
        )

        generate_ass_file(
            ass_path=ass_path,
            captions=caption_dicts,
            style=payload.style.model_dump(),
            video_w=target_w,
            video_h=target_h,
        )

        output_video = (
            EXPORTS_DIR / f"{project.id}_{job_id[:8]}_{payload.resolution}.mp4"
        )
        last_reported = 0.0

        def on_progress(pct: float, msg: str):
            nonlocal last_reported
            if pct - last_reported >= 3.0 or pct >= 99.0:
                last_reported = pct
                job.progress = pct
                job.message = msg
                db.commit()

        render_video_with_captions(
            job_id=job_id,
            input_video=Path(project.video_path),
            ass_path=ass_path,
            output_video=output_video,
            target_w=target_w,
            target_h=target_h,
            duration=project.duration or 1.0,
            on_progress=on_progress,
            sequence=payload.sequence,
        )

        job.status = "completed"
        job.progress = 100.0
        job.output_path = str(output_video)
        job.message = f"Export complete ({target_w}x{target_h})"
        db.commit()

    except Exception as exc:
        job = db.query(RenderJob).filter(RenderJob.id == job_id).first()
        if job:
            if str(exc) == "CANCELLED":
                job.status = "cancelled"
                job.message = "Render cancelled by user."
            else:
                job.status = "failed"
                job.message = f"Render failed: {exc}"
            db.commit()
    finally:
        for suffix in (".ass", ".ffgraph", ".cube"):
            ass_path.with_suffix(suffix).unlink(missing_ok=True)
        db.close()


@router.post("/render/{project_id}", response_model=JobStatusResponse)
def start_render(
    project_id: str,
    payload: RenderRequest,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
):
    project = db.query(Project).filter(Project.id == project_id).first()
    if not project or not project.video_path:
        raise HTTPException(status_code=404, detail="Project or video not found.")

    job = RenderJob(
        project_id=project_id,
        job_type="render",
        status="queued",
        progress=0.0,
        message="Queued for FFmpeg rendering...",
        settings=payload.model_dump(mode="json", exclude={"sequence": {"cube"}}),
    )
    db.add(job)
    db.commit()
    db.refresh(job)

    background_tasks.add_task(run_render_job, job.id, project_id, payload)
    return job


@router.get("/render/{job_id}", response_model=JobStatusResponse)
def get_render_status(job_id: str, db: Session = Depends(get_db)):
    job = db.query(RenderJob).filter(RenderJob.id == job_id).first()
    if not job:
        raise HTTPException(status_code=404, detail="Render job not found.")
    return job


@router.post("/render/{job_id}/cancel")
def cancel_render(job_id: str, db: Session = Depends(get_db)):
    job = db.query(RenderJob).filter(RenderJob.id == job_id).first()
    if not job:
        raise HTTPException(status_code=404, detail="Render job not found.")

    if job.status not in ("queued", "processing"):
        raise HTTPException(409, "Job has ended")
    cancel_render_process(job_id)
    job.status = "cancelled"
    job.message = "Render cancelled by user."
    db.commit()
    return {"status": "cancelled", "id": job_id}


@router.get("/download/{job_id}")
def download_rendered_video(job_id: str, db: Session = Depends(get_db)):
    job = db.query(RenderJob).filter(RenderJob.id == job_id).first()
    if not job or job.status != "completed" or not job.output_path:
        raise HTTPException(status_code=404, detail="Completed export not found.")

    file_path = Path(job.output_path)
    if not file_path.exists():
        raise HTTPException(status_code=404, detail="Export file missing on disk.")

    return FileResponse(
        path=str(file_path),
        media_type="video/mp4",
        filename=f"NewCaps_{file_path.name}",
    )


@router.get("/export/{project_id}/{fmt}")
def export_subtitles(project_id: str, fmt: str, db: Session = Depends(get_db)):
    fmt = fmt.lower()
    if fmt not in ("srt", "vtt"):
        raise HTTPException(status_code=400, detail="Format must be 'srt' or 'vtt'.")

    project = db.query(Project).filter(Project.id == project_id).first()
    if not project:
        raise HTTPException(status_code=404, detail="Project not found.")

    captions = (
        db.query(Caption)
        .filter(Caption.project_id == project_id)
        .order_by(Caption.order_index)
        .all()
    )
    from app.models.models import EditState
    from app.schemas.caption import CaptionSchema

    edit = db.get(EditState, project_id)
    if edit and "caps" in edit.data:
        captions = [CaptionSchema(**c) for c in edit.data["caps"]]
    if not captions:
        raise HTTPException(
            status_code=404, detail="No captions found for this project."
        )

    safe_name = (project.name or "captions").replace('"', "").strip()

    if fmt == "srt":
        blocks = []
        for idx, cap in enumerate(captions, start=1):
            start = _format_srt_time(cap.start)
            end = _format_srt_time(cap.end)
            blocks.append(f"{idx}\n{start} --> {end}\n{cap.text.strip()}")
        content = "\n\n".join(blocks) + "\n"
        return PlainTextResponse(
            content=content,
            media_type="application/x-subrip; charset=utf-8",
            headers={"Content-Disposition": f'attachment; filename="{safe_name}.srt"'},
        )

    blocks = ["WEBVTT"]
    for cap in captions:
        start = _format_vtt_time(cap.start)
        end = _format_vtt_time(cap.end)
        blocks.append(f"{start} --> {end}\n{cap.text.strip()}")
    content = "\n\n".join(blocks) + "\n"
    return PlainTextResponse(
        content=content,
        media_type="text/vtt; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{safe_name}.vtt"'},
    )
