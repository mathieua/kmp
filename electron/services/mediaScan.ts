import * as fsPromises from 'fs/promises'
import * as path from 'path'
import { AUDIO_EXTENSIONS } from './audio'
import { deleteMediaItem, getMediaItems, insertMediaItem, mediaItemExistsByPath, MediaItem } from './database'
import { probe } from './library'

type Category = MediaItem['category']
const CATEGORIES: readonly string[] = ['lullabies', 'music', 'audiobooks']

/** The portal needs an artist; the clock shows its own translated text instead. */
export const UNKNOWN_ARTIST = 'Unknown artist'

/**
 * Makes the portal's database list the same songs as the clock, which plays
 * every audio file in the media folder. Never touches the files themselves.
 */
export async function syncMediaItems(mediaDir: string): Promise<void> {
  // Left behind when the media folder moved: the clock no longer plays these.
  for (const item of getMediaItems()) {
    if (!isInside(mediaDir, item.file_path)) deleteMediaItem(item.id)
  }

  for (const filePath of await findAudioFiles(mediaDir)) {
    if (mediaItemExistsByPath(filePath)) continue
    const song = await describe(mediaDir, filePath)
    // Again: it may have been imported while its tags were being read.
    if (mediaItemExistsByPath(filePath)) continue
    insertMediaItem({ ...song, duration_seconds: 0, file_path: filePath, thumbnail_url: null, source_url: null })
  }
}

function isInside(dir: string, filePath: string): boolean {
  const relative = path.relative(dir, filePath)
  return relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative)
}

async function findAudioFiles(dir: string): Promise<string[]> {
  const files: string[] = []
  for (const entry of await fsPromises.readdir(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name)
    if (entry.isDirectory()) files.push(...await findAudioFiles(fullPath))
    else if (AUDIO_EXTENSIONS.includes(path.extname(entry.name).toLowerCase())) files.push(fullPath)
  }
  return files
}

/** From <category>/<artist>/<song>, else from the file's name and tags. */
async function describe(mediaDir: string, filePath: string): Promise<Pick<MediaItem, 'title' | 'artist' | 'category'>> {
  const folders = path.relative(mediaDir, path.dirname(filePath)).split(path.sep)
  const name = path.basename(filePath, path.extname(filePath))
  const category = CATEGORIES.includes(folders[0]) ? folders[0] as Category : null
  if (category && folders[1]) return { title: name.replace(/-/g, ' '), artist: folders[1], category }
  return { title: name, artist: (await probe(filePath))?.artist ?? UNKNOWN_ARTIST, category: category ?? 'music' }
}
