import { useLayoutEffect, useRef } from "react";
import type { PlannedExport } from "./exporter.js";
import { Button } from "./studio-ui/button.js";

const statusLabel: Record<PlannedExport["status"], string> = {
  render: "Will render",
  reuse: "Will reuse",
  blocked: "Blocked",
};

export function ExportPreview({
  plan,
  errors,
  onClose,
  onConfirm,
}: {
  plan?: PlannedExport[];
  errors?: string[];
  onClose: () => void;
  onConfirm: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    dialog.current?.showModal();
  }, []);

  const canExport = plan?.some(({ status }) => status !== "blocked");
  const rowErrors = new Set(plan?.map(({ error }) => error));
  return (
    <dialog
      ref={dialog}
      className="dk-export-preview"
      aria-labelledby="dk-export-preview-title"
      onClose={onClose}
      onKeyDown={(event) => event.stopPropagation()}
    >
      <div className="border-b border-solid border-studio-border px-4 py-3">
        <h2 id="dk-export-preview-title" className="m-0 text-base">
          Export preview
        </h2>
      </div>
      <div className="max-h-[50dvh] overflow-auto px-4 py-3">
        {!errors && <p role="status">Planning exports…</p>}
        {plan && plan.length > 0 && (
          <ul className="m-0 list-none divide-y divide-studio-border p-0">
            {plan.map(
              ({ selector, path, width, height, status, error }, index) => (
                <li
                  key={`${path}:${index}`}
                  className="grid gap-1 py-2 text-xs"
                >
                  <code className="break-all text-studio-accent">{path}</code>
                  <span className="break-all text-studio-muted">
                    {selector}
                  </span>
                  <span
                    className={status === "blocked" ? "text-studio-error" : ""}
                  >
                    {statusLabel[status]} · {width} × {height} px
                  </span>
                  {error && (
                    <span className="break-words text-studio-error">
                      {error}
                    </span>
                  )}
                </li>
              ),
            )}
          </ul>
        )}
        {errors
          ?.filter((message) => !rowErrors.has(message))
          .map((message, index) => (
            <p key={index} className="break-words text-xs text-studio-error">
              {message}
            </p>
          ))}
        {errors?.length === 0 && !plan?.length && <p>No exports planned.</p>}
      </div>
      <div className="flex justify-end gap-2 border-t border-solid border-studio-border px-4 py-3">
        <Button
          variant="outline"
          className="min-h-8 px-3 text-xs"
          onClick={() => dialog.current?.close()}
        >
          Cancel
        </Button>
        <Button
          className="min-h-8 px-3 text-xs disabled:opacity-50"
          disabled={!canExport}
          onClick={() => {
            dialog.current?.close();
            onConfirm();
          }}
        >
          {canExport && errors?.length
            ? "Export available files"
            : "Confirm export"}
        </Button>
      </div>
    </dialog>
  );
}
