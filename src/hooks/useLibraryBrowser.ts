import { useState, useMemo, useEffect } from 'react'
import { Lang, Route, t } from '../App'
import { Track } from '../types'
import { useLibrary, usePlayback, usePlaylists, useSleepSounds } from './useAudio'
import { searchTracks, sortByTitle, groupTracks, Group } from '../lib/media'

export type Tab = 'songs' | 'artists' | 'albums' | 'search'

const SLEEP_PREFIX = 'sleep-sound:'
const LULLABIES = ['brahms', 'clair', 'twinkle']

/** A sleep sound under its name in the chosen language, which is then also what the player shows. */
function named(track: Track, lang: Lang): Track {
  const id = track.id.slice(SLEEP_PREFIX.length)
  return {
    ...track,
    title: t(lang, `slp_${id}` as Parameters<typeof t>[1]),
    artist: t(lang, LULLABIES.includes(id) ? 'snd_musicbox' : 'soothingSound'),
  }
}

// ── Playlists ──────────────────────────────────────────────────────────────
// "All" (every song, sorted by title) and "Sleep" are built in. Other playlists
// are made in the parent app and keep the order they were given. Without any of
// those "All" opens right away; Sleep and the playlist picker are always one
// tap away via the header buttons.
interface PlaylistView {
  id: string
  name: string
  coverIndex: number   // into SONG_GRADIENTS (resolved at render — App imports this file)
  emoji: string
  ordered: boolean     // keep the playlist's own order instead of sorting by title
  songs: Track[]
}

// Remembered across visits so "back" from the player lands exactly where you were.
interface Nav { playlist: string | null; tab: Tab; artist: string | null; album: string | null; query: string }
let saved: Nav = { playlist: null, tab: 'songs', artist: null, album: null, query: '' }

/** Where you are in the music library, and what it shows. The screens only draw it. */
export function useLibraryBrowser(lang: Lang, onNavigate: (r: Route) => void) {
  const { tracks, isLoading } = useLibrary()
  const player = usePlayback()
  const dbPlaylists = usePlaylists()
  const sleepSounds = useSleepSounds()

  const [playlistId, setPlaylistId] = useState(saved.playlist)
  const [pickerOpen, setPickerOpen] = useState(false)
  const [tab, setTab] = useState<Tab>(saved.tab)
  const [artist, setArtist] = useState(saved.artist)
  const [album, setAlbum] = useState(saved.album)
  const [query, setQuery] = useState(saved.query)
  const [kbOpen, setKbOpen] = useState(saved.tab === 'search' && !saved.query)

  useEffect(() => { saved = { playlist: playlistId, tab, artist, album, query } },
    [playlistId, tab, artist, album, query])

  const views = useMemo<PlaylistView[]>(() => {
    const byPath = new Map(tracks.map(tr => [tr.filepath, tr]))
    return [
      { id: 'all', name: t(lang, 'allPlaylist'), coverIndex: 2, emoji: '🎵', ordered: false, songs: sortByTitle(tracks) },
      ...dbPlaylists.map((p, i) => ({
        id: `p${p.id}`, name: p.name, coverIndex: 3 + i, emoji: '🎶', ordered: true,
        // Songs whose files are gone are skipped.
        songs: p.paths.map(path => byPath.get(path)).filter((tr): tr is Track => !!tr),
      })),
      { id: 'sleep', name: t(lang, 'sleep'), coverIndex: 4, emoji: '🌙', ordered: true, songs: sleepSounds.map(s => named(s, lang)) },
    ]
  }, [tracks, dbPlaylists, sleepSounds, lang])

  // No playlists of their own -> open "All" right away; otherwise show the picker until one is chosen.
  const hasOwnPlaylists = dbPlaylists.length > 0
  const chosen = views.find(v => v.id === playlistId) ?? (hasOwnPlaylists ? null : views[0])
  const playlist = pickerOpen ? null : chosen

  const songs = playlist?.songs ?? []
  const artists = useMemo(() => groupTracks(songs, s => s.artist ?? ''), [songs])
  const albums = useMemo(() => groupTracks(songs, s => s.album ?? ''), [songs])
  const results = useMemo(() => searchTracks(songs, query), [songs, query])

  const count = (n: number) => `${n} ${t(lang, n === 1 ? 'song' : 'songs')}`
  const artistName = (name: string) => name || t(lang, 'unknownArtist')
  const albumName = (name: string) => name || t(lang, 'singles')

  const selectedGroup: Group | null =
    artist !== null ? artists.find(g => g.name === artist) ?? null
    : album !== null ? albums.find(g => g.name === album) ?? null
    : null
  const isSleep = playlist?.id === 'sleep'
  // A plain list: no tabs to browse by artist or album, or to search.
  const inDetail = selectedGroup !== null || isSleep
  const searching = tab === 'search' && kbOpen

  const goTab = (next: Tab) => {
    setTab(next)
    setArtist(null)
    setAlbum(null)
    setKbOpen(next === 'search')
  }

  const back = () => {
    if (selectedGroup) { setArtist(null); setAlbum(null) }
    else if (hasOwnPlaylists) setPickerOpen(true)
    else if (isSleep) choosePlaylist('all')
    else onNavigate('clock')
  }

  const play = (queue: Track[], track: Track) => {
    player.playFrom(queue, track)
    onNavigate('player')
  }

  const choosePlaylist = (id: string) => {
    setPlaylistId(id); setPickerOpen(false); setTab('songs'); setArtist(null); setAlbum(null)
  }
  const closePicker = () => { setPickerOpen(false); onNavigate('clock') }

  const title = selectedGroup
    ? (artist !== null ? artistName(selectedGroup.name) : albumName(selectedGroup.name))
    : !playlist || playlist.id === 'all' ? t(lang, 'myMusic') : playlist.name

  const tabs: { id: Tab; label: string }[] = [
    { id: 'songs', label: t(lang, 'yourSongs') },
    { id: 'artists', label: t(lang, 'artists') },
    { id: 'albums', label: t(lang, 'albums') },
    { id: 'search', label: t(lang, 'search') },
  ]

  return {
    tracks, isLoading, player, views, chosen, playlist, songs, artists, albums, results,
    count, artistName, albumName, selectedGroup, inDetail, searching, title, tabs,
    tab, goTab, query, setQuery, kbOpen, setKbOpen, setArtist, setAlbum,
    openSleep: () => choosePlaylist('sleep'), openPicker: () => setPickerOpen(true), closePicker, choosePlaylist, back, play,
  }
}
