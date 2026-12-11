/** Unknown addresses, and pages that failed to render or load. */
import { ui } from "../../content/ui.ts";
import { buttonClass } from "../ui/button.ts";
import { useLocale } from "./use-locale.ts";

function Status({
  title,
  text,
  retry,
}: {
  title: string;
  text: string;
  retry?: boolean;
}) {
  const locale = useLocale();
  const t = ui[locale];
  return (
    <div className="mx-auto grid min-h-[60svh] max-w-6xl place-content-center justify-items-center gap-5 px-5 py-20 text-center">
      <h1 className="text-4xl font-bold sm:text-5xl">{title}</h1>
      <p className="max-w-md text-ink-2">{text}</p>
      <div className="flex flex-wrap justify-center gap-3">
        {retry && (
          // A full reload fetches again whatever failed to arrive.
          <button
            type="button"
            className={buttonClass("primary")}
            onClick={() => window.location.reload()}
          >
            {t.errors.retry}
          </button>
        )}
        <a
          href={`/${locale}`}
          className={buttonClass(retry ? "secondary" : "primary")}
        >
          {t.errors.home}
        </a>
      </div>
    </div>
  );
}

export function NotFound() {
  const t = ui[useLocale()].errors;
  return <Status title={t.notFoundTitle} text={t.notFoundText} />;
}

export function ErrorState() {
  const t = ui[useLocale()].errors;
  return <Status title={t.errorTitle} text={t.errorText} retry />;
}
