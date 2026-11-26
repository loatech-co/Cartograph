"use client";
import { useCallback, useRef, useState, type ReactNode } from "react";
import { Button } from "./primitives";
import { Dialog } from "./dialog";

type Ask = { title: string; body?: ReactNode; confirm: string; danger?: boolean };

/**
 * One way to confirm a destructive action everywhere (audit G4). Usage:
 *   const [confirmUi, confirm] = useConfirm();
 *   if (await confirm({ title: "Remove Ana?", confirm: "Remove", danger: true })) …
 */
export function useConfirm(): [ReactNode, (a: Ask) => Promise<boolean>] {
  const [ask, setAsk] = useState<Ask | null>(null);
  const resolver = useRef<(v: boolean) => void>(undefined);
  const confirm = useCallback(
    (a: Ask) =>
      new Promise<boolean>((resolve) => {
        resolver.current = resolve;
        setAsk(a);
      }),
    [],
  );
  const close = (v: boolean) => {
    resolver.current?.(v);
    resolver.current = undefined;
    setAsk(null);
  };
  const ui = (
    <Dialog open={!!ask} onClose={() => close(false)} title={ask?.title ?? ""} description={ask?.body} size="sm">
      <div className="mt-1 flex justify-end gap-2">
        <Button variant="ghost" onClick={() => close(false)}>Cancel</Button>
        <Button variant={ask?.danger ? "danger" : "primary"} onClick={() => close(true)} autoFocus>
          {ask?.confirm}
        </Button>
      </div>
    </Dialog>
  );
  return [ui, confirm];
}
