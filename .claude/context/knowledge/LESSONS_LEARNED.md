# Lessons Learned

## Purpose

Preserve useful, verified lessons from actual project work.

Use this file for reusable implementation and workflow knowledge,
not generic programming advice.

## Lessons

No project-specific lessons have been verified and recorded yet.

## Lesson Record Format

### YYYY-MM-DD - Short lesson title

- **Context:** Where the lesson was discovered.
- **Observation:** What happened.
- **Cause:** Why it happened, when known.
- **Lesson:** What should be done differently.
- **Application:** Where the lesson is useful.
- **References:** Related files, issues, or decisions.

## Recording Rules

Record a lesson only when it:

- Comes from actual project experience.
- Can prevent a recurring mistake.
- Provides reusable technical or workflow knowledge.
- Is not already adequately documented elsewhere.

Do not record:

- Generic programming recommendations.
- Routine task summaries.
- Unverified assumptions.
- Temporary details without future value.
- Information duplicated in official documentation.
- Secrets, credentials, or sensitive personal information.

Keep lessons short, specific, and actionable.

## Maintenance

- Update only when a meaningful lesson is discovered.
- Remove obsolete lessons when they no longer apply.
- Do not accumulate lessons just to make this file larger.

- Web videos must be encoded as yuv420p: ffmpeg `xfade` can output 4:4:4, which plays in the built-in browser but shows a blank frame in Safari and hardware decoders (check with `ffprobe -show_entries stream=profile,pix_fmt`).
