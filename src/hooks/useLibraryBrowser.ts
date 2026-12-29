import { useState, useMemo, useEffect } from 'react'
import { Lang, Route, t } from '../App'
import { Track } from '../types'
import { useLibrary, usePlayback, usePlaylists, useSleepSounds } from './useAudio'
import { searchGroups, searchTracks, sortByTitle, groupTracks, Group } from '../lib/media'

export type Tab = 'songs' | 'artists' | 'albums' | 'search'

const SLEEP_PREFIX = 'sleep-sound:'
// Few enough that the matching songs below stay in reach.
const MAX_GROUP_RESULTS = 4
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
interface Place { playlist: string | null; pickerOpen: boolean; tab: Tab; artist: string | null; album: string | null }
interface Nav extends Omit<Place, 'pickerOpen'> {
  query: string
  /** Where search was opened from, to go back there. */
  searchFrom: Place | null
}
let saved: Nav = { playlist: null, tab: 'songs', artist: null, album: null, query: '', searchFrom: null }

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

  const [searchFrom, setSearchFrom] = useState(saved.searchFrom)

  useEffect(() => { saved = { playlist: playlistId, tab, artist, album, query, searchFrom } },
    [playlistId, tab, artist, album, query, searchFrom])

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

  // Search covers the whole library, whichever playlist is open.
  const allSongs = views[0].songs
  const allArtists = useMemo(() => groupTracks(allSongs, s => s.artist ?? ''), [allSongs])
  const allAlbums = useMemo(() => groupTracks(allSongs, s => s.album ?? ''), [allSongs])
  const results = useMemo(() => ({
    artists: searchGroups(allArtists, query, MAX_GROUP_RESULTS),
    albums: searchGroups(allAlbums, query, MAX_GROUP_RESULTS),
    songs: searchTracks(allSongs, query),
  }), [allArtists, allAlbums, allSongs, query])

  const count = (n: number) => `${n} ${t(lang, n === 1 ? 'song' : 'songs')}`
  const artistName = (name: string) => name || t(lang, 'unknownArtist')
  const albumName = (name: string) => name || t(lang, 'singles')

  const selectedGroup: Group | null =
    artist !== null ? (tab === 'search' ? allArtists : artists).find(g => g.name === artist) ?? null
    : album !== null ? (tab === 'search' ? allAlbums : albums).find(g => g.name === album) ?? null
    : null
  const isSleep = playlist?.id === 'sleep'
  // A plain list: no tabs to browse by artist or album, or to search.
  const inDetail = selectedGroup !== null || isSleep
  const searching = tab === 'search' && kbOpen

  const openSearch = () => {
    if (tab !== 'search') setSearchFrom({ playlist: playlistId, pickerOpen: !playlist, tab, artist, album })
    // The other tabs next to search need a playlist that has them.
    if (!chosen || chosen.id === 'sleep') setPlaylistId('all')
    setPickerOpen(false)
    setTab('search')
    setArtist(null)
    setAlbum(null)
    setKbOpen(true)
  }

  const closeSearch = () => {
    setPlaylistId(searchFrom ? searchFrom.playlist : playlistId)
    setPickerOpen(searchFrom?.pickerOpen ?? false)
    setTab(searchFrom?.tab ?? 'songs')
    setArtist(searchFrom?.artist ?? null)
    setAlbum(searchFrom?.album ?? null)
    setKbOpen(false)
  }

  const goTab = (next: Tab) => {
    if (next === 'search') return openSearch()
    setTab(next)
    setArtist(null)
    setAlbum(null)
    setKbOpen(false)
  }

  const back = () => {
    if (selectedGroup) { setArtist(null); setAlbum(null) }
    else if (tab === 'search') closeSearch()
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
  const openPicker = () => {
    if (tab === 'search') goTab('songs')
    setPickerOpen(true)
  }
  // Opened from search results, the group takes the keyboard's place.
  const openArtist = (name: string) => { setArtist(name); setKbOpen(false) }
  const openAlbum = (name: string) => { setAlbum(name); setKbOpen(false) }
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
    tab, goTab, query, setQuery, kbOpen, setKbOpen, openArtist, openAlbum, openSearch, closeSearch,
    openSleep: () => choosePlaylist('sleep'), openPicker, closePicker, choosePlaylist, back, play,
  }
}
