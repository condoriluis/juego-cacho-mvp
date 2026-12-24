'use client'

import React, { useEffect, useRef } from 'react'
import { X } from 'lucide-react'
import type { Game } from '@/lib/engine'
import { sidesOf } from '@/lib/sides'

function Modal({ onClose, label, children }: React.PropsWithChildren<{ onClose: () => void; label: string }>) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = ref.current
    if (d && !d.open) d.showModal()
  }, [])
  return (
    <dialog ref={ref} aria-label={label} onClose={onClose} onClick={(e) => { if (e.target === ref.current) onClose() }}>
      {children}
    </dialog>
  )
}

export function RulesDialog({ onClose }: { onClose: () => void }) {
  return (
    <Modal onClose={onClose} label='Reglas del cacho'>
      <div className='aguayo' />
      <div className='space-y-4 p-5 text-[15px] leading-relaxed'>
        <div className='flex items-center justify-between'>
          <h2 className='text-xl font-extrabold'>Reglas del cacho</h2>
          <button className='icon-btn' onClick={onClose} aria-label='Cerrar'><X size={20} /></button>
        </div>
        <ol className='list-decimal space-y-2 pl-5'>
          <li>Tienes <b>dos tiros</b> por turno con cinco dados.</li>
          <li>Tras el primer tiro puedes anotar <b>de mano</b>, o guardar los dados que quieras y lanzar el resto.</li>
          <li>Tras el segundo tiro <b>debes voltear un dado</b> a su cara opuesta (1↔6, 2↔5, 3↔4) y puedes voltear otro más. Esa jugada es <b>de huevo</b>. Si ya te salió la grande, no hace falta voltear.</li>
          <li>Cada turno llenas una casilla. Solo puedes tachar una con 0 si, después de voltear, ninguna te sirve.</li>
        </ol>
        <table className='w-full text-left'>
          <thead><tr className='text-ink-2 border-b text-sm'><th className='py-1 font-semibold'>Jugada</th><th className='font-semibold'>De mano</th><th className='font-semibold'>De huevo</th></tr></thead>
          <tbody>
            {[['Escalera', 25, 20], ['Full (3 + 2)', 35, 30], ['Póker (4 iguales)', 45, 40], ['Grande (5 iguales)', 'Gana', 50]].map(([a, b, c]) => (
              <tr key={a} className='border-b'><td className='py-1.5'>{a}</td><td className='font-bold'>{b}</td><td className='font-bold'>{c}</td></tr>
            ))}
          </tbody>
        </table>
        <ul className='list-disc space-y-2 pl-5'>
          <li><b>Balas, tontos, tricas, cuadras, quinas y senas</b> suman los dados de ese número (1 al 6).</li>
          <li><b>Escaleras:</b> 1-2-3-4-5 y 2-3-4-5-6.</li>
          <li><b>Dormida:</b> cinco iguales al primer tiro ganan la partida en el acto.</li>
          <li><b>Alalay:</b> también gana en el acto quien tiene la grande y, además, la <b>panza de oro</b> (escalera, full y póker de mano) o póker en los seis números (cuatro dados o más en cada uno).</li>
          <li>Si nadie gana antes, gana quien sume más puntos al llenar las taquillas.</li>
        </ul>
        <h3 className='pt-1 text-lg font-extrabold'>Por parejas</h3>
        <ul className='list-disc space-y-2 pl-5'>
          <li>Cada pareja comparte <b>una taquilla</b> y tiene <b>dos intentos</b> por turno, uno por compañero.</li>
          <li>El primero anota su jugada o la deja <b>sobre</b>, por ejemplo «sobre 10 a la quina», para que su compañero intente mejorarla.</li>
          <li>Si quedó sobre, el segundo anota esa jugada o la suya. Si el primero ya anotó, el segundo puede anotar otra o pasar.</li>
          <li>Si al primero nada le sirve, no tacha: pasa. Solo se tacha si ninguno de los dos logra anotar.</li>
          <li>El campeonato es <b>al mejor de tres</b> partidos.</li>
        </ul>
        <p className='text-ink-2 text-sm'>Reglas de campeonato del cacho alalay. El anfitrión puede desactivar la dormida y el alalay.</p>
      </div>
    </Modal>
  )
}

const REASON = { dormida: '¡Dormida! Cinco iguales al primer tiro', panza: '¡Alalay! Panza de oro', numeros: '¡Alalay! Póker en todos los números', puntos: 'Mayor puntaje' }
const COLORS = ['#c8102e', '#f6b40e', '#1f8a4c', '#c2185b', '#1b4f9c']

export function ResultDialog({ game, onRematch, onLobby, onExit, onClose }: { game: Game; onRematch?: () => void; onLobby?: () => void; onExit: () => void; onClose: () => void }) {
  const { winners, reason } = game.result!
  const { series } = game
  const champion = series != null && series.champion !== null
  const won = (id: string) => winners.includes(id)
  const ranking = sidesOf(game).sort((a, b) => Number(won(b.id)) - Number(won(a.id)) || b.score - a.score)
  const names = ranking.filter((s) => won(s.id)).map((s) => s.name)
  const title = names.length > 1 ? `Empate: ${names.join(series ? ' / ' : ' y ')}` : champion ? `Campeones: ${names[0]}` : `${series ? 'Ganaron' : 'Ganó'} ${names[0]}`
  return (
    <Modal onClose={onClose} label='Fin de la partida'>
      <div className='aguayo' />
      <div className='confetti' aria-hidden>
        {Array.from({ length: 28 }, (_, i) => (
          <i key={i} style={{ left: `${(i * 37) % 100}%`, background: COLORS[i % 5], animationDelay: `${(i % 9) * 0.12}s` }} />
        ))}
      </div>
      <div className='relative p-6 text-center'>
        <p className='text-ink-2 font-semibold'>{REASON[reason]}</p>
        <h2 className='mt-1 text-3xl font-extrabold text-balance'>{title}</h2>
        {series && <p className='text-ink-2 mt-2 text-sm'>{champion ? 'Serie ganada al mejor de tres partidos' : 'Serie al mejor de tres: gana la primera pareja con dos partidos'}</p>}
        <ol className='my-5 space-y-1.5 text-left'>
          {ranking.map((s, i) => (
            <li key={s.id} className={`flex items-center justify-between gap-3 rounded-xl px-4 py-2.5 ${won(s.id) ? 'bg-[var(--best-bg)] font-bold text-[var(--best-ink)]' : 'bg-paper-2'}`}>
              <span>{i + 1}. {s.name}{series && <span className='block text-xs font-medium'>Partidos ganados: {series.wins[s.team]}</span>}</span><span className='tabular-nums'>{s.score}</span>
            </li>
          ))}
        </ol>
        <div className='grid gap-2'>
          {onRematch
            ? <button className='btn btn-primary' onClick={onRematch}>{!series ? 'Jugar la revancha' : champion ? 'Jugar otra serie' : 'Siguiente partido'}</button>
            : <p className='text-ink-2 py-2 text-sm'>El anfitrión puede iniciar {series && !champion ? 'el siguiente partido' : 'la revancha'}.</p>}
          {onLobby && <button className='btn' onClick={onLobby}>Cambiar jugadores o modalidad</button>}
          <button className='btn' onClick={onExit}>Volver al inicio</button>
        </div>
      </div>
    </Modal>
  )
}
