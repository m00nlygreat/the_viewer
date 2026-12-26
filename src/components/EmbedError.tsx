import { TriangleAlert } from 'lucide-react'
import type { ReactNode } from 'react'

interface Props {
  path: string
  message: string
  children?: ReactNode
}

export function EmbedError({ path, message, children }: Props) {
  return <span className="embed-error" role="alert">
    <TriangleAlert size={15} aria-hidden="true" />
    <span className="embed-error-detail">
      <span>{message}</span>
      <span><span className="visually-hidden">참조 경로 </span><bdi className="embed-error-path">{path}</bdi></span>
      {children}
    </span>
  </span>
}
