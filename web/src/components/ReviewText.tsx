import { useState } from 'react'

interface Props {
  text: string
  limit?: number
  inverted?: boolean
}

export default function ReviewText({ text, limit = 150, inverted = false }: Props) {
  const [expanded, setExpanded] = useState(false)
  const clean = text.trim()
  if (!clean) return null

  const needsClamp = clean.length > limit
  const shown = !needsClamp || expanded ? clean : `${clean.slice(0, limit).trimEnd()}…`

  return (
    <span>
      “{shown}”
      {needsClamp && (
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          style={{
            marginLeft: 6,
            padding: 0,
            border: 'none',
            background: 'transparent',
            color: inverted ? '#F68D61' : 'var(--accent-text)',
            fontWeight: 700,
            fontSize: '0.8em',
            cursor: 'pointer',
            textDecoration: 'underline',
          }}
        >
          {expanded ? 'Show less' : 'Read more'}
        </button>
      )}
    </span>
  )
}
