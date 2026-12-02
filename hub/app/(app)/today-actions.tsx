"use client";
import { useTransition } from "react";
import { MenuItem, Popover, toast, toastError } from "~/components/overlays";
import { Button } from "~/components/ui";
import {
  followedUp,
  setNextStep,
  setStatus,
  updateApplication,
} from "~/lib/actions";
import { addDays, describe, today } from "~/lib/dates";
import type { NextStep, Status } from "~/lib/types";

export function DueActions({ id, next }: { id: string; next: NextStep }) {
  const [pending, start] = useTransition();
  const postpone = (date: string) =>
    start(async () => {
      await setNextStep(id, { ...next, date });
      toast(`Reporté au ${describe(date, false)}`);
    });
  const month = (() => {
    const d = new Date();
    return `${d.getFullYear() + (d.getMonth() === 11 ? 1 : 0)}-${String(((d.getMonth() + 1) % 12) + 1).padStart(2, "0")}`;
  })();
  return (
    <div className="flex shrink-0 items-center gap-1.5">
      <Popover
        align="end"
        button={(props) => (
          <Button size="sm" variant="ghost" {...props}>
            Reporter
          </Button>
        )}
      >
        {(close) => (
          <>
            {[
              ["Dans 3 jours", addDays(today(), 3)],
              ["Dans une semaine", addDays(today(), 7)],
              ["Dans deux semaines", addDays(today(), 14)],
              ["Le mois prochain", month],
            ].map(([label, date]) => (
              <MenuItem
                key={label}
                onSelect={() => {
                  close();
                  postpone(date);
                }}
                hint={describe(date, false)}
              >
                {label}
              </MenuItem>
            ))}
          </>
        )}
      </Popover>
      <Button
        size="sm"
        icon="check"
        busy={pending}
        onClick={() =>
          start(async () => {
            try {
              await setNextStep(id, null);
              toast("Étape faite", {
                action: { label: "Annuler", run: () => setNextStep(id, next) },
              });
            } catch (error) {
              toastError(error);
            }
          })
        }
      >
        Fait
      </Button>
    </div>
  );
}

export function QuietActions({ id, status }: { id: string; status: Status }) {
  const [pending, start] = useTransition();
  return (
    <div className="flex shrink-0 items-center gap-1.5">
      <Button
        size="sm"
        variant="ghost"
        onClick={() =>
          start(async () => {
            await setStatus(id, "no_response");
            toast("Classée sans réponse", {
              action: { label: "Annuler", run: () => setStatus(id, status) },
            });
          })
        }
      >
        Classer sans réponse
      </Button>
      <Button
        size="sm"
        icon="send"
        busy={pending}
        onClick={() =>
          start(async () => {
            await followedUp(id);
            toast("Relance notée dans le suivi", {
              action: {
                label: "Me le rappeler dans 1 semaine",
                run: () =>
                  updateApplication(id, {
                    next: {
                      date: addDays(today(), 7),
                      note: "Relancer à nouveau",
                    },
                  }),
              },
            });
          })
        }
      >
        J'ai relancé
      </Button>
    </div>
  );
}

export function NewApplicationButton() {
  return (
    <Button
      variant="primary"
      icon="plus"
      onClick={() =>
        window.dispatchEvent(new CustomEvent("carnet:new-application"))
      }
    >
      Nouvelle candidature
    </Button>
  );
}
