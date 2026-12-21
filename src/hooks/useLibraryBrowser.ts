import { useState, useMemo, useEffect } from 'react'
import { Lang, Route, t } from '../App'
import { Track } from '../types'
import { useLibrary, usePlayback, usePlaylists } from './useAudio'
import { searchTracks, sortByTitle, groupTracks, Group } from '../lib/media'

export type Tab = 'songs' | 'artists' | 'albums' | 'search'

// ── Playlists ──────────────────────────────────────────────────────────────
// "All" is built in (every song, sorted by title). Other playlists are made in
// the parent app and keep the order they were given. With only "All" it opens
// right away; the playlist picker is always one tap away via the header button.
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
    ]
  }, [tracks, dbPlaylists, lang])

  // Only "All" -> open it right away; otherwise show the picker until one is chosen.
  const chosen = views.find(v => v.id === playlistId) ?? (views.length === 1 ? views[0] : null)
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
  const inDetail = selectedGroup !== null
  const searching = tab === 'search' && kbOpen

  const goTab = (next: Tab) => {
    setTab(next)
    setArtist(null)
    setAlbum(null)
    setKbOpen(next === 'search')
  }

  const back = () => {
    if (inDetail) { setArtist(null); setAlbum(null) }
    else if (views.length > 1) setPickerOpen(true)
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
    openPicker: () => setPickerOpen(true), closePicker, choosePlaylist, back, play,
  }
}
