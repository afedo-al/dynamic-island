import { useEffect, useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import { invoke } from "@tauri-apps/api/core";
import { useSettings, type Settings } from "../shared/useSettings";

type Choices = Pick<
  Settings,
  "components" | "hideTaskbar" | "dockMode" | "customVolumeKeys" | "winHotkeys" | "autostart"
>;
type StepId = "intro" | "components" | "taskbar" | "keys" | "startup";

const spring = { type: "spring", stiffness: 380, damping: 32 } as const;

/**
 * Bienvenida de la primera ejecución. Nada del sistema se toca hasta que la
 * persona pulsa «Listo»: ocultar la barra, teclas de volumen, inicio automático.
 * Vienen marcadas las opciones con las que Mareola funciona como se espera
 * (dock en lugar de la barra, abrirse con Windows); se pueden desmarcar aquí.
 */
export function Welcome() {
  const [settings, update] = useSettings();
  const [step, setStep] = useState(0);
  const [dir, setDir] = useState(1);
  const [saving, setSaving] = useState(false);
  const [choices, setChoices] = useState<Choices>({
    components: "both",
    hideTaskbar: true,
    dockMode: "smart",
    customVolumeKeys: true,
    winHotkeys: true,
    autostart: true,
  });

  // Si ya hay ajustes guardados (al reabrir la bienvenida), partir de ellos.
  // biome-ignore lint/correctness/useExhaustiveDependencies: solo al cargar los ajustes, no en cada cambio.
  useEffect(() => {
    if (settings.onboarded) {
      setChoices({
        components: settings.components,
        hideTaskbar: settings.hideTaskbar,
        dockMode: settings.dockMode,
        customVolumeKeys: settings.customVolumeKeys,
        winHotkeys: settings.winHotkeys,
        autostart: settings.autostart,
      });
    }
  }, [settings.onboarded]);

  const set = (patch: Partial<Choices>) => setChoices((c) => ({ ...c, ...patch }));
  // El paso de la barra solo tiene sentido si se usa el dock.
  const steps: StepId[] = [
    "intro",
    "components",
    ...(choices.components !== "island" ? ["taskbar" as const] : []),
    "keys",
    "startup",
  ];
  const STEPS = steps.length;
  const current = steps[Math.min(step, STEPS - 1)];
  const go = (to: number) => {
    setDir(to > step ? 1 : -1);
    setStep(to);
  };

  const finish = async () => {
    setSaving(true);
    await update({ ...choices, onboarded: true });
    await invoke("close_welcome").catch(() => {});
  };

  return (
    <div className="welcome">
      <div className="welcome-bg" aria-hidden="true">
        <span className="wb b1" />
        <span className="wb b2" />
        <span className="wb b3" />
      </div>

      <main>
        <AnimatePresence mode="wait" custom={dir} initial={false}>
          <motion.section
            key={current}
            className="step"
            custom={dir}
            initial={{ opacity: 0, x: dir * 40, filter: "blur(6px)" }}
            animate={{ opacity: 1, x: 0, filter: "blur(0px)" }}
            exit={{ opacity: 0, x: dir * -40, filter: "blur(6px)" }}
            transition={{ duration: 0.28, ease: [0.2, 0.8, 0.2, 1] }}
          >
            {current === "intro" && <Intro />}
            {current === "components" && <ComponentsStep c={choices} set={set} />}
            {current === "taskbar" && <TaskbarStep c={choices} set={set} />}
            {current === "keys" && <KeysStep c={choices} set={set} />}
            {current === "startup" && <StartupStep c={choices} set={set} />}
          </motion.section>
        </AnimatePresence>
      </main>

      <footer>
        <div className="dots" role="group" aria-label={`Paso ${step + 1} de ${STEPS}`}>
          {Array.from({ length: STEPS }, (_, i) => (
            <button
              type="button"
              key={i}
              className={i === step ? "on" : ""}
              onClick={() => go(i)}
              aria-label={`Ir al paso ${i + 1}`}
            >
              {i === step && <motion.span layoutId="dot" className="dot-on" transition={spring} />}
            </button>
          ))}
        </div>
        <div className="nav">
          {step > 0 && (
            <button type="button" className="ghost" onClick={() => go(step - 1)}>
              Atrás
            </button>
          )}
          {step < STEPS - 1 ? (
            <motion.button className="primary" whileTap={{ scale: 0.96 }} onClick={() => go(step + 1)}>
              {step === 0 ? "Empezar" : "Siguiente"}
            </motion.button>
          ) : (
            <motion.button className="primary" whileTap={{ scale: 0.96 }} onClick={finish} disabled={saving}>
              {saving ? "Guardando…" : "Listo"}
            </motion.button>
          )}
        </div>
      </footer>
    </div>
  );
}

type StepProps = { c: Choices; set: (p: Partial<Choices>) => void };

function Intro() {
  return (
    <>
      <div className="hero" aria-hidden="true">
        <div className="hero-screen">
          <motion.span
            className="hero-island"
            animate={{ width: [90, 150, 120, 90], height: [22, 22, 46, 22] }}
            transition={{ duration: 6, repeat: Infinity, ease: "easeInOut" }}
          />
          <span className="hero-dock">
            {[0, 1, 2, 3, 4].map((i) => (
              <motion.i
                key={i}
                animate={{ y: [0, -5, 0] }}
                transition={{ duration: 1.6, repeat: Infinity, delay: i * 0.18, ease: "easeInOut" }}
              />
            ))}
          </span>
        </div>
      </div>
      <h1>Tu escritorio, más vivo</h1>
      <p className="lead">
        Un Island arriba que se adapta a lo que haces (música, descargas, tareas, avisos) y un dock abajo con tus apps.
        Antes de empezar, elige cómo quieres que funcione. Podrás cambiarlo todo después en Ajustes.
      </p>
    </>
  );
}

function ComponentsStep({ c, set }: StepProps) {
  return (
    <>
      <h2>¿Qué quieres usar?</h2>
      <p className="lead">El Island arriba, el dock abajo, o los dos.</p>
      <div className="cards three">
        <Choice
          on={c.components === "both"}
          onClick={() => set({ components: "both" })}
          title="Los dos"
          text="Island arriba, dock abajo."
          art={<span className="art art-pair" />}
        />
        <Choice
          on={c.components === "island"}
          onClick={() => set({ components: "island" })}
          title="Solo el Island"
          text="Sin dock."
          art={<span className="art art-island" />}
        />
        <Choice
          on={c.components === "dock"}
          onClick={() => set({ components: "dock" })}
          title="Solo el dock"
          text="Sin Island."
          art={<span className="art" />}
        />
      </div>
    </>
  );
}

function TaskbarStep({ c, set }: StepProps) {
  return (
    <>
      <h2>La barra de tareas</h2>
      <p className="lead">¿Quieres que el dock reemplace a la barra de Windows?</p>
      <div className="cards">
        <Choice
          on={c.hideTaskbar}
          onClick={() => set({ hideTaskbar: true })}
          title="Usar el dock"
          text="La barra de Windows se oculta mientras la app esté abierta. Al salir, vuelve sola."
          art={<span className="art art-dock" />}
        />
        <Choice
          on={!c.hideTaskbar}
          onClick={() => set({ hideTaskbar: false })}
          title="Mantener la barra"
          text="La barra de Windows se queda y el dock se coloca justo encima."
          art={<span className="art art-both" />}
        />
      </div>
      <div className="row">
        <div>
          <strong>Comportamiento del dock</strong>
          <span>Inteligente: se esconde solo cuando una ventana lo tapa.</span>
        </div>
        <Segmented
          value={c.dockMode}
          options={[
            ["fixed", "Fijo"],
            ["smart", "Inteligente"],
            ["autohide", "Auto-ocultar"],
          ]}
          onChange={(dockMode) => set({ dockMode })}
        />
      </div>
    </>
  );
}

function KeysStep({ c, set }: StepProps) {
  const island = c.components !== "dock";
  const dockBar = c.components !== "island" && c.hideTaskbar;
  return (
    <>
      <h2>Teclas</h2>
      <p className="lead">La app puede encargarse de algunas teclas para que todo se vea en el Island.</p>
      <div className={`row ${island ? "" : "muted"}`}>
        <div>
          <strong>Teclas de volumen</strong>
          <span>
            {island
              ? "El Island muestra el volumen y deja de salir el indicador de Windows."
              : "Solo funciona con el Island."}
          </span>
        </div>
        <Toggle
          on={c.customVolumeKeys && island}
          disabled={!island}
          onChange={(customVolumeKeys) => set({ customVolumeKeys })}
        />
      </div>
      <div className={`row ${dockBar ? "" : "muted"}`}>
        <div>
          <strong>Win + 1…9</strong>
          <span>
            {dockBar ? "Abren las apps del dock por orden." : "Solo funciona si el dock reemplaza a la barra."}
          </span>
        </div>
        <Toggle on={c.winHotkeys && dockBar} disabled={!dockBar} onChange={(winHotkeys) => set({ winHotkeys })} />
      </div>
      <p className="note">Ninguna tecla se guarda ni se envía a ningún sitio: solo se reconocen estas combinaciones.</p>
    </>
  );
}

function StartupStep({ c, set }: StepProps) {
  return (
    <>
      <h2>Ya casi está</h2>
      <p className="lead">Un último detalle.</p>
      <div className="row">
        <div>
          <strong>Abrir al iniciar Windows</strong>
          <span>Para que el Island y el dock estén siempre listos al encender el equipo.</span>
        </div>
        <Toggle on={c.autostart} onChange={(autostart) => set({ autostart })} />
      </div>
      <ul className="tips">
        <li>Pasa el cursor por el Island para abrirlo.</li>
        <li>Los Ajustes están en el engranaje del Island o en el icono de la bandeja.</li>
        <li>Para salir, usa el icono de la bandeja → Salir: la barra de Windows vuelve como estaba.</li>
      </ul>
    </>
  );
}

// ---- Controles ----

function Choice({
  on,
  onClick,
  title,
  text,
  art,
}: {
  on: boolean;
  onClick: () => void;
  title: string;
  text: string;
  art: ReactNode;
}) {
  return (
    <motion.button
      className={`choice ${on ? "on" : ""}`}
      onClick={onClick}
      whileTap={{ scale: 0.98 }}
      aria-pressed={on}
    >
      {art}
      <strong>{title}</strong>
      <span>{text}</span>
      {on && (
        <motion.i layoutId="choice-check" className="check" transition={spring}>
          ✓
        </motion.i>
      )}
    </motion.button>
  );
}

function Toggle({ on, onChange, disabled }: { on: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <button
      type="button"
      className={`toggle ${on ? "on" : ""}`}
      role="switch"
      aria-checked={on}
      disabled={disabled}
      onClick={() => onChange(!on)}
    >
      <motion.span className="knob" layout transition={{ type: "spring", stiffness: 600, damping: 34 }} />
    </button>
  );
}

function Segmented<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: [T, string][];
  onChange: (v: T) => void;
}) {
  return (
    <div className="segmented" role="radiogroup">
      {options.map(([v, label]) => (
        <button
          type="button"
          key={v}
          role="radio"
          aria-checked={value === v}
          className={value === v ? "on" : ""}
          onClick={() => onChange(v)}
        >
          {value === v && <motion.span layoutId="seg" className="seg-on" transition={spring} />}
          <span>{label}</span>
        </button>
      ))}
    </div>
  );
}
