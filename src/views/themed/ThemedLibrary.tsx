import { ReactNode } from 'react'
import type { Route } from '../../App'
import { Mood, Theme, Track } from '../../types'
import { useLibraryBrowser } from '../../hooks/useLibraryBrowser'
import { artworkUrl, firstArtwork, formatTime, Group } from '../../lib/media'
import { OnScreenKeyboard } from '../../components/OnScreenKeyboard'
import { IconChevronRight, IconClose, IconList, IconMoon, IconSearch } from '../../components/Icons'
import { Note, Play } from '../../themes/icons'
import { MusicBar } from './MusicBar'
import { useLang } from '../../themes/lang'
import { Panel } from './Panel'

interface Props {
  theme: Theme
  mood: Mood
  onNavigate: (r: Route) => void
  onVolume: () => void
}

function Art({ src, round, children }: { src?: string; round?: boolean; children: ReactNode }) {
  const url = artworkUrl(src)
  return <div className={`ts-cover ts-thumb${round ? ' ts-thumb--round' : ''}`}>{url ? <img src={url} alt="" /> : children}</div>
}

interface RowProps { art: ReactNode; title: string; sub?: string; end?: ReactNode; active?: boolean; onClick: () => void }

const Row = ({ art, title, sub, end, active, onClick }: RowProps) => (
  <button className="ts-row ts-row--art" aria-pressed={!!active} onClick={onClick}>
    {art}
    <span className="ts-row-text">
      <span className="ts-row-title ts-ellipsis">{title}</span>
      {sub && <span className="ts-row-sub ts-ellipsis">{sub}</span>}
    </span>
    {end}
  </button>
)

export function ThemedLibrary({ theme, mood, onNavigate, onVolume }: Props) {
  const { lang, tr, say } = useLang()
  const lib = useLibraryBrowser(lang, onNavigate)
  const { player, playlist, tab, query } = lib

  const footer = player.currentTrack && !lib.searching
    ? <MusicBar theme={theme} onNavigate={onNavigate} onVolume={onVolume} />
    : undefined

  const songs = (list: Track[]) => list.map(track => {
    const active = player.currentTrack?.id === track.id
    return (
      <Row key={track.id} active={active} title={track.title} sub={[track.artist, track.album].filter(Boolean).join(' · ')}
        art={<Art src={track.artwork}>{track.sleep ? <IconMoon size={24} /> : <Note size={24} />}</Art>}
        end={active && player.isPlaying ? <Play /> : track.duration ? <span className="ts-row-end">{formatTime(track.duration)}</span> : null}
        onClick={() => lib.play(list, track)} />
    )
  })

  const groups = (list: Group[], kind: 'artist' | 'album') => (
    <div className="ts-grid">
      {list.map(g => {
        const name = kind === 'artist' ? lib.artistName(g.name) : lib.albumName(g.name)
        return (
          <Row key={g.name || '__none'} title={name} sub={lib.count(g.tracks.length)}
            art={<Art src={firstArtwork(g.tracks)} round={kind === 'artist'}>{name.charAt(0).toUpperCase()}</Art>}
            onClick={() => (kind === 'artist' ? lib.openArtist(g.name) : lib.openAlbum(g.name))} />
        )
      })}
    </div>
  )

  const empty = (title: string, hint?: string) => (
    <div className="ts-empty"><strong>{title}</strong>{hint}</div>
  )

  const searchResults = () => {
    const { artists, albums, songs: found } = lib.results
    if (artists.length + albums.length + found.length === 0) return empty(tr('noResults'))
    if (artists.length + albums.length === 0) return songs(found)
    return (
      <>
        {artists.length > 0 && <><div className="ts-list-label">{tr('artists')}</div>{groups(artists, 'artist')}</>}
        {albums.length > 0 && <><div className="ts-list-label">{tr('albums')}</div>{groups(albums, 'album')}</>}
        {found.length > 0 && <><div className="ts-list-label">{tr('yourSongs')}</div>{songs(found)}</>}
      </>
    )
  }

  const titleWithSearch = (title: string) => (
    <>
      <div className="ts-panel-title ts-ellipsis">{title}</div>
      <div className="ts-tabs">
        <button className="ts-tab ts-tab--icon" onClick={lib.openSearch}><IconSearch size={26} />{tr('search')}</button>
      </div>
    </>
  )

  if (!playlist) {
    return (
      <Panel theme={theme} mood={mood} onBack={lib.closePicker} head={titleWithSearch(tr('playlists'))} footer={footer}>
        <div className="ts-scroll">
          {lib.views.map(p => (
            <Row key={p.id} active={lib.chosen?.id === p.id} title={p.name} sub={lib.count(p.songs.length)}
              art={<Art src={firstArtwork(p.songs)}>{p.id === 'sleep' ? <IconMoon size={24} /> : <Note size={24} />}</Art>} end={<IconChevronRight size={26} />}
              onClick={() => lib.choosePlaylist(p.id)} />
          ))}
        </div>
      </Panel>
    )
  }

  const head = lib.inDetail ? titleWithSearch(lib.title) : (
    <div className="ts-tabs ts-tabs--fill">
      {lib.tabs.map(tb => (
        <button key={tb.id} className="ts-tab" aria-pressed={tab === tb.id} aria-label={tb.label} onClick={() => lib.goTab(tb.id)}>
          {tb.id === 'search' ? <IconSearch size={26} /> : tb.label}
        </button>
      ))}
      <button className="ts-tab" aria-label={tr('sleep')} onClick={lib.openSleep}><IconMoon size={26} /></button>
      <button className="ts-tab" aria-label={tr('playlists')} onClick={lib.openPicker}><IconList size={26} /></button>
    </div>
  )

  let body: ReactNode
  if (lib.isLoading && lib.tracks.length === 0) body = empty('…')
  else if ((tab === 'search' ? lib.tracks : lib.songs).length === 0) body = empty(tr('noMusic'), tr('addMusicHint'))
  else if (lib.selectedGroup) body = songs(lib.selectedGroup.tracks)
  else if (tab === 'songs') body = songs(lib.songs)
  else if (tab === 'artists') body = groups(lib.artists, 'artist')
  else if (tab === 'albums') body = groups(lib.albums, 'album')
  else if (!query) body = empty(tr('search'), tr('searchHint'))
  else body = searchResults()

  const field = (
    <div className="ts-field" onClick={() => lib.setKbOpen(true)}>
      <IconSearch size={24} />
      <span className={`ts-row-text ts-ellipsis${query ? '' : ' ts-placeholder'}`}>{query || tr('search')}</span>
      {query && <button aria-label={say('Effacer', 'Clear')} onClick={e => { e.stopPropagation(); lib.setQuery('') }}><IconClose size={26} /></button>}
    </div>
  )

  if (lib.searching) {
    return (
      <Panel theme={theme} mood={mood} onBack={() => (query ? lib.setKbOpen(false) : lib.closeSearch())} head={field}>
        <div className="ts-scroll">{body}</div>
        <OnScreenKeyboard mode="text" compact lang={lang} value={query} onChange={lib.setQuery} onDone={() => lib.setKbOpen(false)} />
      </Panel>
    )
  }

  return (
    <Panel theme={theme} mood={mood} onBack={lib.back} head={head} footer={footer}>
      {tab === 'search' && !lib.inDetail && field}
      <div className="ts-scroll" key={`${playlist.id}-${tab}-${lib.inDetail}`}>{body}</div>
    </Panel>
  )
}
