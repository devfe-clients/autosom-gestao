import { useEffect, useRef, useState } from "react"
import { BellOff, RotateCcw, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { useAuth } from "@/lib/auth"

/* ------------------------------------------------------------------ */
/* Configuracao                                                        */
/* ------------------------------------------------------------------ */

const DIAS_DEZEMBRO = [28, 29, 30, 31]
const DIAS_JANEIRO = [1]

function anoAlvoAnoNovo(data = new Date()): number {
  const ano = data.getFullYear()
  const mes = data.getMonth()
  if (mes === 11) return ano + 1
  if (mes === 0) return ano
  return ano + 1
}

function chaveDesativado(ano = anoAlvoAnoNovo()): string {
  return `autosom_anonovo_desativado_${ano}`
}

let fechadoNestaSessao = false

function modoUrl(): "forcar" | "reset" | null {
  const q = new URLSearchParams(window.location.search)
  const v = q.get("anonovo")
  if (v === "1" || q.get("previewAnoNovo") === "true") return "forcar"
  if (v === "reset") return "reset"
  return null
}

function dentroDaJanela(data = new Date()): boolean {
  const mes = data.getMonth()
  const dia = data.getDate()
  if (mes === 11) return DIAS_DEZEMBRO.includes(dia)
  if (mes === 0) return DIAS_JANEIRO.includes(dia)
  return false
}

function desativadoNoStorage(ano = anoAlvoAnoNovo()): boolean {
  try {
    return window.localStorage.getItem(chaveDesativado(ano)) === "true"
  } catch {
    return false
  }
}

/* ------------------------------------------------------------------ */
/* Engine de fogos de artificio (Canvas 2D)                            */
/* ------------------------------------------------------------------ */

function parseColor(c: string) {
  if (!c) return { r: 255, g: 209, b: 102 }
  if (c[0] === "#") {
    let h = c.slice(1)
    if (h.length === 3) {
      h = h
        .split("")
        .map((x) => x + x)
        .join("")
    }
    const n = parseInt(h.slice(0, 6), 16)
    return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 }
  }
  const m = c.match(/[\d.]+/g)
  if (m && m[0] && m[1] && m[2]) return { r: +m[0], g: +m[1], b: +m[2] }
  return { r: 255, g: 209, b: 102 }
}

function hslToRgb(h: number, s: number, l: number) {
  if (s === 0) {
    const v = Math.round(l * 255)
    return { r: v, g: v, b: v }
  }
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s
  const p = 2 * l - q
  const hue = (t: number) => {
    if (t < 0) t += 1
    if (t > 1) t -= 1
    if (t < 1 / 6) return p + (q - p) * 6 * t
    if (t < 1 / 2) return q
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6
    return p
  }
  return {
    r: Math.round(hue(h + 1 / 3) * 255),
    g: Math.round(hue(h) * 255),
    b: Math.round(hue(h - 1 / 3) * 255),
  }
}

const FIELD = 1.5
const APEX_LO = 0.65
const APEX_HI = 1.45
const CAM_DIST = 3.4
const G0 = 2.2
const CAP = 9000
const DEFAULT_COLORS = [
  "#FFD166",
  "#FF4D6D",
  "#4CC9F0",
  "#B15CFF",
  "#FF0000",
  "#007FFF",
  "#C1FF00",
]
const GRAVITY = 0.55 * G0
const RAINBOW_SAT = 0.9 * 0.9 + 0.1

type FogosApi = {
  salva: () => void
}

type FogosProps = {
  colors?: string[]
  background?: string
  rate?: number
  sparks?: number
  size?: number
  trail?: number
  speed?: number
  tilt?: number
  apiRef?: { current: FogosApi | null }
}

function FogosCanvas({
  colors = DEFAULT_COLORS,
  background = "#05060a",
  rate = 100,
  sparks = 290,
  size = 94,
  trail = 77,
  speed = 73,
  tilt = 45,
  apiRef,
}: FogosProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const live = useRef({
    colors,
    background,
    rate,
    sparks,
    size,
    trail,
    speed,
    tilt,
  })
  live.current = { colors, background, rate, sparks, size, trail, speed, tilt }

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext("2d")
    if (!ctx) return
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    let raf = 0

    const P = {
      x: new Float32Array(CAP),
      y: new Float32Array(CAP),
      z: new Float32Array(CAP),
      vx: new Float32Array(CAP),
      vy: new Float32Array(CAP),
      vz: new Float32Array(CAP),
      life: new Float32Array(CAP),
      max: new Float32Array(CAP),
      r: new Float32Array(CAP),
      g: new Float32Array(CAP),
      b: new Float32Array(CAP),
    }
    let cursor = 0
    let rockets: {
      x: number
      z: number
      y: number
      vy: number
      r: number
      g: number
      b: number
    }[] = []
    let acc = 0
    let last = 0

    const pickColor = () => {
      const list = live.current.colors
      if (Array.isArray(list) && list.length > 0) {
        const i = Math.min(list.length - 1, (Math.random() * list.length) | 0)
        return parseColor(list[i] ?? "#FFD166")
      }
      return hslToRgb(Math.random(), RAINBOW_SAT, 0.6)
    }

    const spawnRocket = () => {
      const apex = APEX_LO + Math.random() * (APEX_HI - APEX_LO)
      const col = pickColor()
      rockets.push({
        x: (Math.random() * 2 - 1) * FIELD,
        z: (Math.random() * 2 - 1) * FIELD,
        y: 0,
        vy: Math.sqrt(2 * GRAVITY * apex),
        r: col.r,
        g: col.g,
        b: col.b,
      })
    }

    const burst = (rk: (typeof rockets)[number]) => {
      const n = Math.max(20, live.current.sparks | 0)
      const spread = 0.9 * (live.current.size / 100)
      for (let i = 0; i < n; i++) {
        const u = Math.random() * 2 - 1
        const th = Math.random() * Math.PI * 2
        const rr = Math.sqrt(1 - u * u)
        const spd = spread * (0.45 + Math.random() * 0.55)
        const c = cursor
        cursor = (cursor + 1) % CAP
        P.x[c] = rk.x
        P.y[c] = rk.y
        P.z[c] = rk.z
        P.vx[c] = rr * Math.cos(th) * spd
        P.vy[c] = u * spd
        P.vz[c] = rr * Math.sin(th) * spd
        const life = 1.1 + Math.random() * 0.9
        P.life[c] = life
        P.max[c] = life
        P.r[c] = rk.r
        P.g[c] = rk.g
        P.b[c] = rk.b
      }
    }

    const salva = () => {
      rockets = []
      acc = 0
      for (let k = 0; k < 4; k++) {
        spawnRocket()
      }
    }

    const api: FogosApi = { salva }
    if (apiRef) apiRef.current = api

    const sizeCanvas = () => {
      const W = Math.max(1, canvas.clientWidth || 1)
      const H = Math.max(1, canvas.clientHeight || 1)
      const bw = Math.floor(W * dpr)
      const bh = Math.floor(H * dpr)
      if (canvas.width !== bw || canvas.height !== bh) {
        canvas.width = bw
        canvas.height = bh
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
        const bg = parseColor(live.current.background)
        ctx.fillStyle = `rgb(${bg.r},${bg.g},${bg.b})`
        ctx.fillRect(0, 0, W, H)
      }
      return { W, H }
    }

    const render = (now: number) => {
      const { W, H } = sizeCanvas()
      if (!last) last = now
      let dt = (now - last) / 1000
      last = now
      if (dt > 0.05) dt = 0.05
      dt *= Math.max(0, live.current.speed) / 100
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)

      const bg = parseColor(live.current.background)
      const fade = 0.5 - (live.current.trail / 100) * 0.47
      ctx.globalCompositeOperation = "source-over"
      ctx.globalAlpha = 1
      ctx.fillStyle = `rgba(${bg.r},${bg.g},${bg.b},${fade})`
      ctx.fillRect(0, 0, W, H)

      const a = (live.current.tilt * Math.PI) / 180
      const cosA = Math.cos(a)
      const sinA = Math.sin(a)
      const focal = Math.min(W, H) * 0.9
      const cx = W / 2
      const cy = H / 2

      const project = (x: number, y: number, z: number) => {
        const depth = -y * sinA + z * cosA + CAM_DIST
        if (depth <= 0.05) return null
        const vUp = y * cosA + z * sinA
        const persp = focal / depth
        return {
          sx: cx + x * persp,
          sy: cy - vUp * persp,
          dscale: CAM_DIST / depth,
        }
      }

      acc += dt
      const interval = 1 / (0.2 + (live.current.rate / 100) * 3.8)
      let guard = 0
      while (acc >= interval && guard < 8) {
        acc -= interval
        if (rockets.length < 40) spawnRocket()
        guard++
      }

      ctx.globalCompositeOperation = "lighter"
      const sizeF = live.current.size / 100

      for (let i = rockets.length - 1; i >= 0; i--) {
        const rk = rockets[i]
        if (!rk) continue
        rk.vy -= GRAVITY * dt
        rk.y += rk.vy * dt
        if (rk.vy <= 0 || rk.y <= 0) {
          burst(rk)
          rockets.splice(i, 1)
          continue
        }
        const p = project(rk.x, rk.y, rk.z)
        if (p) {
          const s = Math.max(1, Math.min(6, Math.round(2.4 * sizeF * p.dscale)))
          ctx.globalAlpha = 1
          ctx.fillStyle = `rgb(${rk.r | 0},${rk.g | 0},${rk.b | 0})`
          ctx.fillRect((p.sx - s / 2) | 0, (p.sy - s / 2) | 0, s, s)
        }
      }

      const drag = Math.pow(0.5, dt)
      for (let c = 0; c < CAP; c++) {
        let lf = P.life[c] ?? 0
        if (lf <= 0) continue
        lf -= dt
        if (lf <= 0) {
          P.life[c] = 0
          continue
        }
        P.life[c] = lf
        P.vy[c] = ((P.vy[c] ?? 0) - GRAVITY * dt) * drag
        P.vx[c] = (P.vx[c] ?? 0) * drag
        P.vz[c] = ((P.vz[c] ?? 0) * drag)
        const x = (P.x[c] = (P.x[c] ?? 0) + (P.vx[c] ?? 0) * dt)
        const y = (P.y[c] = (P.y[c] ?? 0) + (P.vy[c] ?? 0) * dt)
        const z = (P.z[c] = (P.z[c] ?? 0) + (P.vz[c] ?? 0) * dt)
        const p = project(x, y, z)
        if (!p) continue
        const max = P.max[c] || 1
        const bright = lf / max
        ctx.globalAlpha = bright * bright
        const s = Math.max(1, Math.min(5, Math.round((0.8 + sizeF) * p.dscale)))
        ctx.fillStyle = `rgb(${(P.r[c] ?? 255) | 0},${(P.g[c] ?? 209) | 0},${(P.b[c] ?? 102) | 0})`
        ctx.fillRect((p.sx - s / 2) | 0, (p.sy - s / 2) | 0, s, s)
      }

      ctx.globalAlpha = 1
      raf = requestAnimationFrame(render)
    }

    salva()
    raf = requestAnimationFrame(render)
    return () => {
      cancelAnimationFrame(raf)
      if (apiRef && apiRef.current === api) apiRef.current = null
    }
  }, [apiRef])

  return (
    <canvas
      ref={canvasRef}
      style={{ display: "block", width: "100%", height: "100%" }}
    />
  )
}

/* ------------------------------------------------------------------ */
/* Componente exportado                                                */
/* ------------------------------------------------------------------ */

const STYLE_ANO_NOVO = `
@keyframes an-pulse{0%,100%{transform:scale(1);filter:drop-shadow(0 0 18px rgba(255,209,102,.35))}50%{transform:scale(1.03);filter:drop-shadow(0 0 30px rgba(255,209,102,.65))}}
@keyframes an-selo-entrar{0%{opacity:0;transform:translate(-50%,-44%) scale(.88);filter:drop-shadow(0 0 0 rgba(255,209,102,0))}65%{opacity:.85}100%{opacity:1;transform:translate(-50%,-50%) scale(1);filter:drop-shadow(0 0 28px rgba(255,209,102,.32))}}
.an-ano-titulo{animation:an-pulse 2.8s ease-in-out infinite}
.an-selo-centro{position:absolute;left:50%;top:59%;z-index:10;pointer-events:none;transform:translate(-50%,-50%);animation:an-selo-entrar 1.8s cubic-bezier(.22,1,.36,1) both}
@media (prefers-reduced-motion:reduce){.an-ano-titulo,.an-selo-centro{animation:none;opacity:1;transform:translate(-50%,-50%)}}
`

export function AnimacaoAnoNovo() {
  const { usuario } = useAuth()
  const ehDona = usuario?.perfil === "proprietaria"
  const [aberto, setAberto] = useState(false)
  const [cicloSelo, setCicloSelo] = useState(0)
  const fogosRef = useRef<FogosApi | null>(null)

  const ano = anoAlvoAnoNovo()

  useEffect(() => {
    if (!ehDona) {
      setAberto(false)
      return
    }
    const urlMode = modoUrl()
    if (urlMode === "reset") {
      try {
        window.localStorage.removeItem(chaveDesativado(ano))
      } catch {
        /* ignora */
      }
      fechadoNestaSessao = false
      setAberto(true)
      return
    }
    const desativado = desativadoNoStorage(ano)
    const liberado = urlMode === "forcar" || (dentroDaJanela() && !desativado)
    setAberto(liberado && !fechadoNestaSessao)
  }, [ehDona, ano])

  useEffect(() => {
    if (!aberto) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") fechar()
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [aberto])

  const fechar = () => {
    fechadoNestaSessao = true
    setAberto(false)
  }

  const desativar = () => {
    try {
      window.localStorage.setItem(chaveDesativado(ano), "true")
    } catch {
      /* storage indisponivel: apenas fecha */
    }
    fechar()
  }

  if (!aberto || !ehDona) return null

  return (
    <div
      className="nao-imprimir fixed inset-0 z-100 flex items-center justify-center bg-black/75 p-3 backdrop-blur-sm sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label={`Mensagem de Ano Novo ${ano}`}
    >
      <style>{STYLE_ANO_NOVO}</style>
      <div className="relative flex h-[94svh] w-[96vw] max-w-350 flex-col justify-between overflow-hidden rounded-3xl border border-white/15 bg-[#05060a] text-white shadow-2xl">
        <div className="pointer-events-none absolute inset-0">
          <FogosCanvas apiRef={fogosRef} />
          <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(5,6,10,0.12)_0%,rgba(5,6,10,0.58)_100%)]" />
        </div>

        <div key={cicloSelo} className="an-selo-centro flex items-center justify-center">
          <img
            src="/SELO.png"
            alt="Selo Adriano Auto Som"
            style={{ width: "min(56vw, 46svh)", height: "min(56vw, 46svh)" }}
            className="max-h-136 max-w-136 object-contain"
          />
        </div>

        <div className="relative z-10 flex items-start justify-between px-4 pt-4 sm:px-6 sm:pt-5">
          <div className="w-20 sm:w-24" />
          <div className="pointer-events-none flex flex-col items-center gap-1.5 text-center">
            <span className="text-[10px] font-semibold uppercase tracking-[0.32em] text-amber-200/90">
              Adriano Auto Som
            </span>
            <p className="font-display text-2xl font-bold italic text-white/95 drop-shadow sm:text-4xl">
              Feliz Ano Novo!
            </p>
            <h2 className="an-ano-titulo font-display bg-linear-to-b from-[#fff5b8] via-[#ffd166] to-[#d9820b] bg-clip-text text-6xl font-black tracking-tight text-transparent sm:text-8xl">
              {ano}
            </h2>
            <p className="max-w-lg text-xs text-white/85 drop-shadow sm:text-sm">
              Que {ano} seja um ano de muitas conquistas, saúde e prosperidade para você e toda a equipe da Adriano Auto Som!
            </p>
            <p className="text-[11px] text-white/60">
              Exibido automaticamente nos dias 28 a 31 de dezembro e 1º de janeiro.
            </p>
          </div>

          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="z-20 text-white hover:bg-white/10 hover:text-white"
            onClick={fechar}
          >
            <X className="mr-1 h-4 w-4" />
            Fechar
          </Button>
        </div>

        <div className="relative z-20 flex flex-wrap items-center justify-center gap-2 px-3 pb-4 pt-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="border-white/25 bg-black/50 text-white hover:bg-white/15 hover:text-white"
            onClick={() => {
              fogosRef.current?.salva()
              setCicloSelo((n) => n + 1)
            }}
          >
            <RotateCcw className="mr-1.5 h-4 w-4" />
            Soltar fogos de novo
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="bg-black/30 text-white/80 hover:bg-white/10 hover:text-white"
            onClick={desativar}
          >
            <BellOff className="mr-1.5 h-4 w-4" />
            Não mostrar novamente neste Ano Novo
          </Button>
        </div>
      </div>
    </div>
  )
}

export default AnimacaoAnoNovo