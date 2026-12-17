// "Where do I find it?": the steps to the account ID, under the field that takes it (onboarding and
// Settings). The ID is read from the user-info cookie on warframe.com (src/lib/accountId.ts).

import { ExternalLink, ShieldAlert } from "lucide-react";
import { Fragment } from "react";
import { openExternal } from "@/lib/backend";
import { useI18n } from "@/lib/i18n";

/** Copy with `backticks` around the names to type or look for, shown as code. */
function Coded({ text }: { text: string }) {
  return (
    <>
      {text.split("`").map((part, i) => (i % 2 ? <code key={i}>{part}</code> : <Fragment key={i}>{part}</Fragment>))}
    </>
  );
}

export function AccountIdHowTo() {
  const { t } = useI18n();
  return (
    <details className="howto">
      <summary>{t("onb.howTo")}</summary>
      <ol>
        <li>{t("onb.howTo.1")}</li>
        <li>
          <Coded text={t("onb.howTo.2")} />
        </li>
        <li>
          <Coded text={t("onb.howTo.3")} />
        </li>
      </ol>
      <p className="howto-warn">
        <ShieldAlert className="i i-xs" aria-hidden="true" />
        {t("onb.howTo.warn")}
      </p>
      <button type="button" className="btn btn-ghost btn-sm" onClick={() => void openExternal("https://www.warframe.com/")}>
        {t("onb.openSite")}
        <ExternalLink className="i i-xs" />
      </button>
    </details>
  );
}
