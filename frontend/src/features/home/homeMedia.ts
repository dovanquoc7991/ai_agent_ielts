/** Screen recordings of the app shown in the Library and Practice panels (files under public/home/). */
export interface HomeMedia {
  webm: string
  mp4: string
  poster: string
}

const clip = (name: string): HomeMedia => ({
  webm: `/home/${name}.webm`,
  mp4: `/home/${name}.mp4`,
  poster: `/home/${name}-poster.jpg`,
})

/** Recorded with e2e/capture-home-media.mjs. A `null` entry makes the panel show a drawn placeholder. */
export const HOME_MEDIA: Record<'library' | 'practice', HomeMedia | null> = {
  library: clip('library'),
  practice: clip('practice'),
}
