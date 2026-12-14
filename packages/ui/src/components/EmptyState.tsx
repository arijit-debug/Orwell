import { Button } from "./Button.js"

/**
 * The one empty-screen shape: a title, an honest sentence, maybe a way out.
 *
 * `nota` is one more short line under the sentence; `segunda` a second way out,
 * drawn first and quieter (1.4.13: "Explore communities" next to "Create a community").
 */
export function EmptyState({
  title,
  body,
  nota,
  action,
  segunda,
}: {
  title: string
  body: string
  nota?: string | undefined
  action?: { label: string; onClick: () => void } | undefined
  segunda?: { label: string; onClick: () => void } | undefined
}): React.JSX.Element {
  const accoes = (
    <>
      {segunda && (
        <Button variant="ghost" onClick={segunda.onClick}>
          {segunda.label}
        </Button>
      )}
      {action && (
        <Button variant="primary" onClick={action.onClick}>
          {action.label}
        </Button>
      )}
    </>
  )
  return (
    <div className="empty-state">
      <h2>{title}</h2>
      <p>{body}</p>
      {nota && <p className="empty-state-nota">{nota}</p>}
      {segunda ? <div className="empty-state-accoes">{accoes}</div> : accoes}
    </div>
  )
}
