// First run: find the log (for a friendly name), take the account ID, load the public profile.
// Warframe stopped writing the account ID to EE.log, so step 2 asks for it once.

import { Check, ClipboardPaste, ExternalLink, FolderSearch, KeyRound, Loader2, ShieldCheck, UserRoundSearch } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useState } from "react";
import { BrandMark, Seal } from "@/components/primitives";
import { openExternal } from "@/lib/backend";
import { useI18n } from "@/lib/i18n";
import { mrLabel } from "@/lib/mastery";
import { ease } from "@/lib/motion";
import { useLogHint } from "@/lib/queries";
import { useUser } from "@/lib/store";
import { useSync } from "@/lib/sync";
import type { Platform, ProfileSnapshot } from "@/lib/types";
import { useUi } from "@/lib/ui";
import { errorText } from "./Mastery";

const PLATFORMS: [Platform, string][] = [
  ["pc", "PC"],
  ["ps", "PlayStation"],
  ["xbox", "Xbox"],
  ["switch", "Switch"],
];

const isId = (s: string) => /^[0-9a-f]{24}$/i.test(s.trim());

type StepState = "wait" | "run" | "ok" | "fail";

export function Onboarding() {
  const { t } = useI18n();
  const hint = useLogHint();
  const user = useUser();
  const sync = useSync();
  const [id, setId] = useState(user.accountId ?? "");
  const [touched, setTouched] = useState(false);
  const [loaded, setLoaded] = useState<ProfileSnapshot | null>(null);
  const [paste, setPaste] = useState(false);
  const [raw, setRaw] = useState("");

  const s1: StepState = hint.isPending ? "run" : hint.data?.logFound ? "ok" : "fail";
  const valid = isId(id);
  const s2: StepState = loaded || valid ? "ok" : touched && id ? "fail" : "run";
  const s3: StepState = loaded ? "ok" : sync.status === "syncing" ? "run" : sync.status === "error" ? "fail" : valid ? "run" : "wait";

  const load = async () => {
    user.set({ accountId: id.trim().toLowerCase() });
    const p = await sync.run(id.trim().toLowerCase());
    if (p) setLoaded(p);
  };
  const doImport = async () => {
    const p = await sync.importRaw(raw);
    if (p) setLoaded(p);
  };
  const finish = () => {
    user.set({ onboarded: true });
    useUi.getState().setOnboarding(false);
    useUi.getState().go("foundry");
  };

  return (
    <div className="page">
      <div className="onb">
        <motion.div
          className="onb-card"
          initial={{ opacity: 0, y: 16, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.6, ease: ease.emerge }}
        >
          <div className="onb-emblem" aria-hidden="true">
            <span className="orb" />
            <span className="orb2" />
            <span className="scan" />
            <BrandMark size={52} className="" />
          </div>
          <h1>{t("onb.title")}</h1>
          <p>{t("onb.body")}</p>

          <ol className="steps">
            <Step state={s1} icon={<FolderSearch className="i i-sm" />} title={t("onb.s1")}>
              <span className={`d${s1 === "run" ? " mono" : ""}`}>
                {s1 === "run"
                  ? t("onb.s1run")
                  : s1 === "ok"
                    ? hint.data?.displayName
                      ? t("onb.s1ok", { name: hint.data.displayName })
                      : t("onb.s1okNoName")
                    : t("onb.s1fail")}
              </span>
            </Step>

            <Step state={s2 === "fail" ? "fail" : s2} icon={<KeyRound className="i i-sm" />} title={t("onb.s2")} soft={s2 === "fail"}>
              {loaded ? (
                <span className="d">{t("onb.s2ok")}</span>
              ) : (
                <>
                  <span className="d">{t("onb.s2d")}</span>
                  <div className="help">
                    <div className="id-row">
                      <input
                        className={`field mono${touched && id && !valid ? " bad" : ""}`}
                        value={id}
                        placeholder={t("onb.idPh")}
                        spellCheck={false}
                        autoComplete="off"
                        maxLength={40}
                        aria-label={t("set.manual")}
                        aria-invalid={touched && !!id && !valid}
                        onChange={(e) => setId(e.target.value.replace(/\s/g, ""))}
                        onBlur={() => setTouched(true)}
                        onKeyDown={(e) => e.key === "Enter" && valid && void load()}
                      />
                      <div className="seg" role="group" aria-label={t("onb.platform")}>
                        {PLATFORMS.map(([p, label]) => (
                          <button key={p} type="button" aria-pressed={user.platform === p} onClick={() => user.set({ platform: p })} className="seg-txt">
                            {label}
                          </button>
                        ))}
                      </div>
                    </div>
                    {touched && id && !valid && <div className="field-err">{t("err.code.invalid-id")}</div>}
                    <details className="howto">
                      <summary>{t("onb.howTo")}</summary>
                      <p>{t("onb.howTo.b")}</p>
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => void openExternal("https://www.warframe.com/")}>
                        {t("onb.openSite")}
                        <ExternalLink className="i i-xs" />
                      </button>
                    </details>
                  </div>
                </>
              )}
            </Step>

            <Step state={s3} icon={<UserRoundSearch className="i i-sm" />} title={t("onb.s3")}>
              {s3 === "run" && sync.status === "syncing" ? (
                <span className="d">{t("onb.s3run")}</span>
              ) : loaded ? (
                <span className="d">{t("onb.s3ok", { name: loaded.displayName, mr: mrLabel(loaded.masteryRank) })}</span>
              ) : sync.status === "error" ? (
                <div className="help">
                  <span className="err-line">{errorText(t, sync.error)}</span>
                </div>
              ) : (
                <span className="d">{t("onb.wait")}</span>
              )}
              {!loaded && (
                <div className="help">
                  <button type="button" className="btn btn-primary btn-sm" disabled={!valid || sync.status === "syncing"} onClick={() => void load()}>
                    {sync.status === "syncing" ? <Loader2 className="i i-sm spin" /> : null}
                    {t("onb.load")}
                  </button>
                  <button type="button" className="btn btn-ghost btn-sm" aria-expanded={paste} onClick={() => setPaste((v) => !v)}>
                    <ClipboardPaste className="i i-sm" />
                    {t("onb.paste")}
                  </button>
                  <AnimatePresence initial={false}>
                    {paste && (
                      <motion.div
                        className="paste"
                        initial={{ height: 0, opacity: 0 }}
                        animate={{ height: "auto", opacity: 1 }}
                        exit={{ height: 0, opacity: 0 }}
                        transition={{ duration: 0.3, ease: ease.emerge }}
                      >
                        <p>{t("onb.pasteHelp")}</p>
                        <textarea
                          className="field mono"
                          rows={3}
                          value={raw}
                          placeholder={t("onb.pastePh")}
                          spellCheck={false}
                          onChange={(e) => setRaw(e.target.value)}
                        />
                        <button type="button" className="btn btn-secondary btn-sm" disabled={!raw.trim() || sync.status === "syncing"} onClick={() => void doImport()}>
                          {t("onb.import")}
                        </button>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              )}
            </Step>
          </ol>

          <AnimatePresence>
            {loaded && (
              <motion.div
                className="found"
                initial={{ opacity: 0, y: 10, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                transition={{ duration: 0.5, ease: ease.emerge }}
              >
                <Seal mr={loaded.masteryRank} />
                <div>
                  <b>{loaded.displayName}</b>
                  <span>
                    {t("mh.rank")} {mrLabel(loaded.masteryRank)}
                  </span>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          <div className="onb-actions">
            {loaded ? (
              <button type="button" className="btn btn-primary" onClick={finish}>
                {t("onb.cta")}
              </button>
            ) : (
              <button type="button" className="btn btn-ghost" onClick={finish}>
                {t("onb.skip")}
              </button>
            )}
          </div>
          <div className="onb-foot">
            <ShieldCheck className="i i-xs" />
            {t("onb.privacy")}
          </div>
        </motion.div>
      </div>
    </div>
  );
}

function Step({
  state,
  icon,
  title,
  children,
  soft,
}: {
  state: StepState;
  icon: React.ReactNode;
  title: string;
  children: React.ReactNode;
  soft?: boolean;
}) {
  return (
    <li className="step" data-s={soft ? "run" : state}>
      <span className="si">
        <AnimatePresence mode="wait" initial={false}>
          <motion.span
            key={state === "ok" ? "ok" : "icon"}
            initial={{ scale: 0.4, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.4, opacity: 0 }}
            transition={{ duration: 0.22, ease: ease.emerge }}
            style={{ display: "grid" }}
          >
            {state === "ok" ? <Check className="i i-sm" /> : icon}
          </motion.span>
        </AnimatePresence>
      </span>
      <div>
        <b>{title}</b>
        {children}
      </div>
    </li>
  );
}
