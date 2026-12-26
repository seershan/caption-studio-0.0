"""Compile timeline seconds to a relative-path FFmpeg graph per export."""

from app.routes.audio import probe, asset


def fade(clip, audio=False):
    a, b = (clip.audioIn, clip.audioOut) if audio else (clip.fadeIn, clip.fadeOut)
    f = "afade" if audio else "fade"
    return (f",{f}=t=in:st=0:d={a:.6f}" if a else "") + (
        f",{f}=t=out:st={max(0,clip.length-b):.6f}:d={b:.6f}" if b else ""
    )


def soundtrack(c, track, tracks):
    t = tracks[track - 1]
    value = (
        0
        if t.mute or c.muted or (any(i.solo for i in tracks) and not t.solo)
        else t.gain * c.gain
    )
    rate = c.speed
    chain = ""
    while rate < 0.5:
        chain += ",atempo=0.5"
        rate *= 2
    return (
        f"atrim=start={c.start:.7f}:end={c.end:.7f},asetpts=PTS-STARTPTS,aresample=48000,"
        f"aformat=sample_fmts=fltp:channel_layouts=stereo{chain},atempo={rate:.7f},"
        f"apad,atrim=duration={c.length:.7f},asetpts=N/SR/TB,volume={value:.5f}"
        + fade(c, True)
    )


def build(seq, source, ass, w, h):
    lines = []
    has_sound = bool(probe(source))
    total = 0
    for i, c in enumerate(seq.video):
        d = c.length
        filters = [
            f"trim=start={c.start:.7f}:end={c.end:.7f}",
            f"setpts=(PTS-STARTPTS)/{c.speed}",
            f"fps={seq.fps}",
            f"scale={w}:{h}:force_original_aspect_ratio=increase",
            f"crop={w}:{h}",
            "setsar=1",
        ]
        if c.zoom != 1:
            filters.extend(
                [f"scale={round(w*c.zoom/2)*2}:{round(h*c.zoom/2)*2}", f"crop={w}:{h}"]
            )
        if c.flipH:
            filters.append("hflip")
        if c.flipV:
            filters.append("vflip")
        if c.rotate:
            filters.append(f"rotate={c.rotate}*PI/180")
        if c.opacity < 1:
            filters.append(
                f"colorchannelmixer=rr={c.opacity}:gg={c.opacity}:bb={c.opacity}"
            )
        filters.extend(
            [
                "format=yuv444p",
                f"tpad=stop_mode=clone:stop_duration=1",
                f"trim=duration={d:.7f}",
                "settb=AVTB",
            ]
        )
        lines.append("[0:v]" + ",".join(filters) + fade(c) + f"[v{i}]")
        audio = (
            "[0:a]" + soundtrack(c, 1, seq.tracks)
            if has_sound
            else f"anullsrc=r=48000:cl=stereo,atrim=duration={d:.7f}"
        )
        lines.append(audio + f"[a{i}]")
        if not i:
            v, a = "v0", "a0"
        else:
            x = min(c.dissolve, seq.video[i - 1].length / 2, d / 2)
            if x:
                lines.extend(
                    [
                        f"[{v}][v{i}]xfade=transition=fade:duration={x:.7f}:offset={total-x:.7f}[vx{i}]",
                        f"[{a}][a{i}]acrossfade=d={x:.7f}[ax{i}]",
                    ]
                )
            else:
                lines.extend(
                    [
                        f"[{v}][v{i}]concat=n=2:v=1:a=0,fps={seq.fps},settb=AVTB[vx{i}]",
                        f"[{a}][a{i}]concat=n=2:v=0:a=1[ax{i}]",
                    ]
                )
            v, a = f"vx{i}", f"ax{i}"
            total -= x
        total += d
    effects = []
    if seq.cube:
        cube = ass.with_suffix(".cube")
        cube.write_text(
            "LUT_3D_SIZE 17\n"
            + "".join(
                "%.7f %.7f %.7f\n" % tuple(seq.cube[j : j + 3])
                for j in range(0, len(seq.cube), 3)
            )
        )
        effects.append(f"lut3d=file={cube.name}:interp=trilinear")
    effects.append("format=yuv444p")
    if seq.sharpen:
        effects.append(f"unsharp=3:3:{seq.sharpen*1.5}")
    if seq.vignette:
        effects.append(f"vignette=angle={seq.vignette*1.15}")
    if seq.grain:
        effects.append(f"noise=alls={round(seq.grain*25)}:allf=t+u")
    effects.extend([f"ass={ass.name}:fontsdir=../fonts", "format=yuv420p"])
    lines.append(f"[{v}]" + ",".join(effects) + "[picture]")
    sources = [f"[{a}]"]
    for i, c in enumerate(seq.audio):
        if not c.asset or not asset(c.asset).exists():
            raise ValueError("Music or SFX source missing")
        if c.at >= total:
            continue
        lines.append(
            f"amovie=../audio/{c.asset}.m4a,"
            + soundtrack(c, c.track, seq.tracks)
            + f",adelay={round(c.at*48000)}S:all=1[m{i}]"
        )
        sources.append(f"[m{i}]")
    norm = ",loudnorm=I=-16:TP=-1.5:LRA=11,aresample=48000" if seq.normalize else ""
    lines.append(
        "".join(sources)
        + f"amix=inputs={len(sources)}:normalize=0:duration=first{norm},apad,atrim=duration={total:.7f}[mix]"
    )
    script = ass.with_suffix(".ffgraph")
    script.write_text(";\n".join(lines), encoding="utf8")
    return [
        "-filter_complex_threads",
        "2",
        "-filter_complex_script",
        script.name,
        "-map",
        "[picture]",
        "-map",
        "[mix]",
        "-t",
        f"{total:.7f}",
    ], total
