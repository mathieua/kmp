import { useState } from 'react'
import { CopyModal } from '../components/devices/CopyModal'
import { useMediaLibrary } from '../hooks/useMediaLibrary'
import { CategoryTabs } from '../components/library/CategoryTabs'
import { LibrarySearch } from '../components/library/LibrarySearch'
import { ArtistGroup } from '../components/library/ArtistGroup'
import { EmptyState } from '../components/library/EmptyState'
import type { MediaItem } from '../types/portal.types'

export function LibraryPage() {
  const { items, isLoading, activeCategory, setCategory, searchQuery, setSearchQuery, deleteItem, updateItem } = useMediaLibrary()

  // Songs being picked for a copy (null = not picking), and those in the open copy dialog
  const [selectedIds, setSelectedIds] = useState<Set<number> | null>(null)
  const [copying, setCopying] = useState<MediaItem[] | null>(null)

  // Only what is on screen counts: a filter must not hide songs about to be copied.
  const selectedItems = items.filter(i => selectedIds?.has(i.id))
  const allSelected = items.length > 0 && selectedItems.length === items.length

  function select(ids: number[], selected: boolean) {
    setSelectedIds(prev => {
      const next = new Set(prev)
      for (const id of ids) if (selected) next.add(id); else next.delete(id)
      return next
    })
  }

  // Group by artist
  const byArtist = items.reduce<Record<string, MediaItem[]>>((acc, item) => {
    if (!acc[item.artist]) acc[item.artist] = []
    acc[item.artist].push(item)
    return acc
  }, {})

  const artists = Object.keys(byArtist).sort()

  return (
    <div>
      <div style={styles.topRow}>
        <h1 style={styles.heading}>Media Library</h1>
        <span style={styles.count}>{items.length} tracks</span>
        {!selectedIds && items.length > 0 && (
          <button onClick={() => setSelectedIds(new Set())} style={{ ...styles.btn, marginLeft: 'auto' }}>Copy to another clock</button>
        )}
      </div>
      {selectedIds && (
        <div style={styles.selectBar}>
          <span style={styles.selectText}>
            {selectedItems.length === 0 ? 'Choose the songs to copy' : `${selectedItems.length} selected`}
          </span>
          <button onClick={() => select(items.map(i => i.id), !allSelected)} style={styles.btn}>
            {allSelected ? 'Unselect all' : 'Select all'}
          </button>
          <button onClick={() => setSelectedIds(null)} style={styles.btn}>Cancel</button>
          <button
            onClick={() => setCopying(selectedItems)}
            disabled={selectedItems.length === 0}
            style={{ ...styles.btn, ...styles.primary, opacity: selectedItems.length === 0 ? 0.5 : 1 }}
          >
            Copy…
          </button>
        </div>
      )}
      <CategoryTabs active={activeCategory} onChange={setCategory} />
      <LibrarySearch value={searchQuery} onChange={setSearchQuery} />
      <div style={styles.list}>
        {isLoading && <div style={styles.loading}>Loading...</div>}
        {!isLoading && artists.length === 0 && (
          <EmptyState message={searchQuery ? 'No tracks match your search' : 'No tracks in this category'} />
        )}
        {artists.map(artist => (
          <ArtistGroup
            key={artist}
            artist={artist}
            tracks={byArtist[artist]}
            onDelete={deleteItem}
            onUpdate={updateItem}
            selectedIds={selectedIds}
            onSelect={select}
          />
        ))}
      </div>
      {copying && (
        <CopyModal
          items={copying}
          onClose={started => { setCopying(null); if (started) setSelectedIds(null) }}
        />
      )}
    </div>
  )
}

const styles: Record<string, React.CSSProperties> = {
  topRow: { display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', gap: 12, marginBottom: 20 },
  heading: { fontSize: 24, fontWeight: 700, margin: 0, color: '#cdd6f4' },
  count: { fontSize: 13, color: '#585b70' },
  btn: { padding: '8px 14px', borderRadius: 6, border: '1px solid #45475a', background: 'none', color: '#cdd6f4', cursor: 'pointer', fontSize: 14 },
  primary: { background: '#cba6f7', color: '#1e1e2e', border: '1px solid #cba6f7', fontWeight: 600 },
  selectBar: { position: 'sticky', top: -24, zIndex: 10, display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, padding: '10px 14px', marginBottom: 20, background: '#313244', borderRadius: 8 },
  selectText: { flex: 1, minWidth: 140, color: '#cdd6f4', fontSize: 14 },
  list: { marginTop: 20 },
  loading: { color: '#585b70', padding: 40, textAlign: 'center' },
}
