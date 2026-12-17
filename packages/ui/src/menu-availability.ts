export function choiceAvailability(chosen: boolean, reason: string | undefined, reasonId: string) {
  const disabled = reason !== undefined && !chosen;
  return { disabled, 'aria-describedby': disabled ? reasonId : undefined };
}

export function mapDeleteAction(onDelete: (() => void) | null, reason: string | undefined) {
  return reason === undefined
    ? { className: 'gap-2', onClick: onDelete ?? undefined }
    : { className: 'items-start gap-2', onClick: undefined };
}
