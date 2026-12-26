from pathlib import Path
from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException
from sqlalchemy.orm import Session

from app.database import SessionLocal, get_db
from app.models.models import Caption, Project, RenderJob, Word
from app.schemas.caption import CaptionSchema, JobStatusResponse, TranscribeRequest
from app.services.alignment_service import align_with_whisperx, group_into_captions
from app.services.whisper_service import extract_audio_wav, transcribe_audio

router = APIRouter(prefix="/api", tags=["Transcription"])
PROJECTS_DIR = Path(__file__).resolve().parent.parent.parent / "storage" / "projects"
PROJECTS_DIR.mkdir(parents=True, exist_ok=True)


def run_transcription_job(
    job_id: str,
    project_id: str,
    language: str | None,
    model_size: str,
    max_words: int,
):
    db = SessionLocal()
    try:
        job = db.query(RenderJob).filter(RenderJob.id == job_id).first()
        project = db.query(Project).filter(Project.id == project_id).first()
        if not job or not project or not project.video_path:
            return

        job.status = "processing"
        job.progress = 10.0
        job.message = "Extracting audio from video..."
        project.status = "transcribing"
        db.commit()

        audio_path = PROJECTS_DIR / f"{project_id}.wav"
        extract_audio_wav(Path(project.video_path), audio_path)

        job.progress = 35.0
        job.message = f"Transcribing speech with Faster-Whisper ({model_size})..."
        db.commit()

        detected_lang, segments = transcribe_audio(
            audio_path, language=language, model_size=model_size
        )

        job.progress = 75.0
        job.message = "Aligning word-level timestamps..."
        db.commit()

        aligned_segments = align_with_whisperx(audio_path, segments, detected_lang)
        caption_blocks = group_into_captions(aligned_segments, max_words=max_words)

        # Replace any previous captions for this project
        db.query(Caption).filter(Caption.project_id == project_id).delete()
        db.flush()

        for idx, block in enumerate(caption_blocks):
            cap = Caption(
                project_id=project_id,
                order_index=idx,
                text=block["text"],
                start=block["start"],
                end=block["end"],
            )
            db.add(cap)
            db.flush()

            for w_idx, w in enumerate(block["words"]):
                db.add(
                    Word(
                        caption_id=cap.id,
                        order_index=w_idx,
                        text=w["text"],
                        start=w["start"],
                        end=w["end"],
                    )
                )

        project.language = detected_lang
        project.status = "ready"
        job.status = "completed"
        job.progress = 100.0
        job.message = f"Done! Detected language: {detected_lang} ({len(caption_blocks)} captions)"
        db.commit()

        audio_path.unlink(missing_ok=True)

    except Exception as exc:
        job = db.query(RenderJob).filter(RenderJob.id == job_id).first()
        project = db.query(Project).filter(Project.id == project_id).first()
        if job:
            job.status = "failed"
            job.message = str(exc)
        if project:
            project.status = "error"
        db.commit()
    finally:
        db.close()


@router.post("/transcribe/{project_id}", response_model=JobStatusResponse)
def start_transcription(
    project_id: str,
    payload: TranscribeRequest,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
):
    project = db.query(Project).filter(Project.id == project_id).first()
    if not project or not project.video_path:
        raise HTTPException(status_code=404, detail="Project or video not found.")

    job = RenderJob(
        project_id=project_id,
        job_type="transcription",
        status="queued",
        progress=0.0,
        message="Queued for transcription...",
    )
    db.add(job)
    db.commit()
    db.refresh(job)

    background_tasks.add_task(
        run_transcription_job,
        job.id,
        project_id,
        payload.language,
        payload.model_size,
        payload.max_words_per_caption,
    )
    return job


@router.get("/jobs/{job_id}", response_model=JobStatusResponse)
def get_job_status(job_id: str, db: Session = Depends(get_db)):
    job = db.query(RenderJob).filter(RenderJob.id == job_id).first()
    if not job:
        raise HTTPException(status_code=404, detail="Job not found.")
    return job


@router.get("/captions/{project_id}", response_model=list[CaptionSchema])
def get_captions(project_id: str, db: Session = Depends(get_db)):
    captions = (
        db.query(Caption)
        .filter(Caption.project_id == project_id)
        .order_by(Caption.order_index)
        .all()
    )
    return captions


@router.put("/captions/{project_id}", response_model=list[CaptionSchema])
def update_captions(
    project_id: str,
    captions_in: list[CaptionSchema],
    db: Session = Depends(get_db),
):
    project = db.query(Project).filter(Project.id == project_id).first()
    if not project:
        raise HTTPException(status_code=404, detail="Project not found.")

    db.query(Caption).filter(Caption.project_id == project_id).delete()
    db.flush()

    saved: list[Caption] = []
    for idx, cap_in in enumerate(captions_in):
        cap = Caption(
            project_id=project_id,
            order_index=idx,
            text=cap_in.text,
            start=cap_in.start,
            end=cap_in.end,
        )
        db.add(cap)
        db.flush()

        for w_idx, w in enumerate(cap_in.words):
            db.add(
                Word(
                    caption_id=cap.id,
                    order_index=w_idx,
                    text=w.text,
                    start=w.start,
                    end=w.end,
                )
            )
        saved.append(cap)

    db.commit()
    return (
        db.query(Caption)
        .filter(Caption.project_id == project_id)
        .order_by(Caption.order_index)
        .all()
    )