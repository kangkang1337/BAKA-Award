/**
 * 海报的小装饰：只有矢量形状，颜色由调用方按该届主题传入。
 * 每张海报段从池子里取 2–3 个，尽量不重复。
 */
export type DecorationKind =
  | 'sparkle'
  | 'ring'
  | 'dots'
  | 'plus'
  | 'slashes'
  | 'diamond'
  | 'triangle'
  | 'wave'
  | 'dotgrid'
  | 'arc'
  | 'quotes'
  | 'brackets'
  | 'cross'
  | 'burst'
  | 'dashes'
  | 'orbit'

export const DECORATION_KINDS: DecorationKind[] = [
  'sparkle', 'ring', 'dots', 'plus', 'slashes', 'diamond', 'triangle', 'wave',
  'dotgrid', 'arc', 'quotes', 'brackets', 'cross', 'burst', 'dashes', 'orbit',
]

export function drawDecoration(
  ctx: CanvasRenderingContext2D,
  kind: DecorationKind,
  cx: number,
  cy: number,
  size: number,
  color: string,
  rotation: number,
) {
  ctx.save()
  ctx.translate(cx, cy)
  ctx.rotate(rotation)
  ctx.strokeStyle = color
  ctx.fillStyle = color
  ctx.lineWidth = Math.max(4, size * 0.09)
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.globalAlpha = 0.55
  const r = size

  switch (kind) {
    case 'sparkle': {
      ctx.beginPath()
      for (let i = 0; i < 8; i += 1) {
        const radius = i % 2 === 0 ? r : r * 0.24
        const angle = (i * Math.PI) / 4 - Math.PI / 2
        const x = Math.cos(angle) * radius
        const y = Math.sin(angle) * radius
        if (i === 0) ctx.moveTo(x, y)
        else ctx.lineTo(x, y)
      }
      ctx.closePath()
      ctx.fill()
      break
    }
    case 'ring': {
      ctx.beginPath()
      ctx.arc(0, 0, r * 0.82, 0, Math.PI * 2)
      ctx.stroke()
      break
    }
    case 'dots': {
      for (let i = -1; i <= 1; i += 1) {
        ctx.beginPath()
        ctx.arc(i * r * 0.42, i * r * 0.42, r * 0.15, 0, Math.PI * 2)
        ctx.fill()
      }
      break
    }
    case 'plus': {
      ctx.beginPath()
      ctx.moveTo(-r * 0.8, 0)
      ctx.lineTo(r * 0.8, 0)
      ctx.moveTo(0, -r * 0.8)
      ctx.lineTo(0, r * 0.8)
      ctx.stroke()
      break
    }
    case 'slashes': {
      for (let i = -1; i <= 1; i += 1) {
        ctx.beginPath()
        ctx.moveTo(i * r * 0.5 - r * 0.3, r * 0.6)
        ctx.lineTo(i * r * 0.5 + r * 0.3, -r * 0.6)
        ctx.stroke()
      }
      break
    }
    case 'diamond': {
      ctx.beginPath()
      ctx.moveTo(0, -r)
      ctx.lineTo(r * 0.72, 0)
      ctx.lineTo(0, r)
      ctx.lineTo(-r * 0.72, 0)
      ctx.closePath()
      ctx.stroke()
      break
    }
    case 'triangle': {
      ctx.beginPath()
      ctx.moveTo(0, -r * 0.85)
      ctx.lineTo(r * 0.9, r * 0.62)
      ctx.lineTo(-r * 0.9, r * 0.62)
      ctx.closePath()
      ctx.stroke()
      break
    }
    case 'wave': {
      ctx.beginPath()
      const steps = 48
      for (let i = 0; i <= steps; i += 1) {
        const x = -r + (2 * r * i) / steps
        const y = Math.sin((i / steps) * Math.PI * 4) * r * 0.28
        if (i === 0) ctx.moveTo(x, y)
        else ctx.lineTo(x, y)
      }
      ctx.stroke()
      break
    }
    case 'dotgrid': {
      for (let gx = -1; gx <= 1; gx += 1) {
        for (let gy = -1; gy <= 1; gy += 1) {
          ctx.beginPath()
          ctx.arc(gx * r * 0.58, gy * r * 0.58, r * 0.09, 0, Math.PI * 2)
          ctx.fill()
        }
      }
      break
    }
    case 'arc': {
      ctx.beginPath()
      ctx.arc(0, r * 0.35, r * 0.8, Math.PI * 1.05, Math.PI * 1.95)
      ctx.stroke()
      break
    }
    case 'quotes': {
      ctx.font = `700 ${Math.round(r * 1.7)}px Georgia, serif`
      ctx.textBaseline = 'middle'
      ctx.textAlign = 'center'
      ctx.fillText('“”', 0, 0)
      break
    }
    case 'brackets': {
      ctx.beginPath()
      ctx.moveTo(-r * 0.6, -r * 0.45)
      ctx.lineTo(-r, -r * 0.45)
      ctx.lineTo(-r, r * 0.45)
      ctx.lineTo(-r * 0.6, r * 0.45)
      ctx.moveTo(r * 0.6, -r * 0.45)
      ctx.lineTo(r, -r * 0.45)
      ctx.lineTo(r, r * 0.45)
      ctx.lineTo(r * 0.6, r * 0.45)
      ctx.stroke()
      break
    }
    case 'cross': {
      ctx.beginPath()
      ctx.moveTo(-r * 0.62, -r * 0.62)
      ctx.lineTo(r * 0.62, r * 0.62)
      ctx.moveTo(r * 0.62, -r * 0.62)
      ctx.lineTo(-r * 0.62, r * 0.62)
      ctx.stroke()
      break
    }
    case 'burst': {
      for (let i = 0; i < 8; i += 1) {
        const angle = (i * Math.PI) / 4
        ctx.beginPath()
        ctx.moveTo(Math.cos(angle) * r * 0.45, Math.sin(angle) * r * 0.45)
        ctx.lineTo(Math.cos(angle) * r, Math.sin(angle) * r)
        ctx.stroke()
      }
      break
    }
    case 'dashes': {
      for (let i = -1; i <= 1; i += 1) {
        ctx.beginPath()
        ctx.moveTo(-r * 0.8, i * r * 0.42)
        ctx.lineTo(r * 0.8, i * r * 0.42)
        ctx.stroke()
      }
      break
    }
    case 'orbit': {
      ctx.beginPath()
      ctx.ellipse(0, 0, r, r * 0.38, 0, 0, Math.PI * 2)
      ctx.stroke()
      ctx.beginPath()
      ctx.arc(r * 0.72, -r * 0.3, r * 0.13, 0, Math.PI * 2)
      ctx.fill()
      break
    }
  }

  ctx.restore()
}
