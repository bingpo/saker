import { useLayoutEffect, useRef } from 'react'
import type { FeedRow } from '../../data/adapt.ts'
import { useRafLoop } from '../../lib/hooks.ts'

const VERTEX = `
attribute vec2 point;
varying vec2 uv;
void main() {
  uv = point * 0.5 + 0.5;
  gl_Position = vec4(point, 0.0, 1.0);
}
`
const FRAGMENT = `
precision mediump float;
varying vec2 uv;
uniform float age;
uniform vec3 tint;
void main() {
  if (age >= 1.65) {
    gl_FragColor = vec4(0.0);
    return;
  }
  float front = age * 0.72 - 0.1;
  float y = uv.y - 0.08 * sin(uv.x * 10.0 + age * 4.0);
  float bus = abs(fract(uv.x * 11.0 + 0.5) - 0.5);
  float band = exp(-abs(y - front) * 17.0);
  float corona = exp(-bus * 16.0) * band;
  float core = exp(-bus * 110.0) * band;
  float ripples = pow(0.5 + 0.5 * sin(y * 155.0 - uv.x * 17.0), 9.0);
  float light = (corona * (0.39 + ripples * 0.31) + core * 0.68) * clamp((1.65 - age) * 2.2, 0.0, 1.0);
  gl_FragColor = vec4(tint + core * 0.25, light);
}
`

function plasma(canvas: HTMLCanvasElement) {
  const gl = canvas.getContext('webgl', { alpha: true, antialias: false, premultipliedAlpha: false })
  if (!gl) return
  const vs = gl.createShader(gl.VERTEX_SHADER)
  const fs = gl.createShader(gl.FRAGMENT_SHADER)
  const program = gl.createProgram()
  const buffer = gl.createBuffer()
  const dispose = () => {
    gl.deleteBuffer(buffer)
    gl.deleteShader(vs)
    gl.deleteShader(fs)
    gl.deleteProgram(program)
  }
  if (!vs || !fs || !program || !buffer) {
    dispose()
    return
  }
  gl.shaderSource(vs, VERTEX)
  gl.shaderSource(fs, FRAGMENT)
  gl.compileShader(vs)
  gl.compileShader(fs)
  gl.attachShader(program, vs)
  gl.attachShader(program, fs)
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    dispose()
    return
  }
  gl.useProgram(program)
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1, 1,-1, -1,1, 1,1]), gl.STATIC_DRAW)
  const point = gl.getAttribLocation(program, 'point')
  gl.vertexAttribPointer(point, 2, gl.FLOAT, false, 0, 0)
  gl.enableVertexAttribArray(point)
  const age = gl.getUniformLocation(program, 'age')
  const tint = gl.getUniformLocation(program, 'tint')
  gl.viewport(0, 0, canvas.width, canvas.height)
  return {
    draw(seconds: number, color: readonly [number, number, number]) {
      gl.uniform1f(age, seconds)
      gl.uniform3f(tint, ...color)
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
    },
    dispose,
  }
}

const TINTS: Record<FeedRow['verb'], readonly [number, number, number]> = {
  派发: [.55, .6, 1], 落账: [1, .62, .26], 完成: [.5, 1, .7], 停止: [1, .23, .36], 目标达成: [1, .86, .4],
}

export function IonPlasma({ latest }: { latest: FeedRow | undefined }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const effect = useRef<ReturnType<typeof plasma>>()
  const seen = useRef(latest?.n ?? 0)
  const elapsed = useRef(2)

  useLayoutEffect(() => {
    if (!canvas.current || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const layer = plasma(canvas.current)
    effect.current = layer
    return () => { effect.current = undefined; layer?.dispose() }
  }, [])

  useRafLoop((dt) => {
    if (!effect.current || !latest) return
    if (latest.n > seen.current) {
      seen.current = latest.n
      elapsed.current = 0
    }
    if (elapsed.current >= 1.65) return
    elapsed.current += dt
    effect.current.draw(elapsed.current, TINTS[latest.verb])
  })

  return <canvas className="ion-plasma" ref={canvas} width={800} height={320} aria-hidden="true" />
}
