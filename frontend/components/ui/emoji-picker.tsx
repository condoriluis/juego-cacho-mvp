'use client'

import React, { useState } from 'react'
import { Smile } from 'lucide-react'
import { Popover, PopoverContent, PopoverTrigger } from './popover'

export const EMOJIS: Record<string, string> = {
  risa: '😂', pensando: '🤔', sorpresa: '😮', tristeza: '😔', llanto: '😭', enojo: '😡',
  like: '👍', aplausos: '👏', bendicion: '🙌', enojado: '🤬', celebrar: '🎉', dados: '🎲',
}

export function EmojiPicker({ onSelect }: { onSelect: (name: string) => void }) {
  const [open, setOpen] = useState(false)
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button className='absolute right-2 bottom-2 grid size-11 place-items-center rounded-full bg-black/30 text-[#f3ead9]' aria-label='Enviar reacción'>
          <Smile size={22} />
        </button>
      </PopoverTrigger>
      <PopoverContent className='w-72 p-2' align='end'>
        <div className='grid grid-cols-6 gap-1'>
          {Object.entries(EMOJIS).map(([name, icon]) => (
            <button key={name} aria-label={`Reacción ${name}`} className='hover:bg-paper-2 h-11 rounded-lg text-2xl'
              onClick={() => { onSelect(name); setOpen(false) }}>
              {icon}
            </button>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  )
}
