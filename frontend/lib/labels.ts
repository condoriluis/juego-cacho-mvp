import type { Box } from './engine'

export const BOX_LABEL: Record<Box, string> = {
  balas: 'Balas', tontos: 'Tontos', trenes: 'Trenes',
  cuadras: 'Cuadras', quinas: 'Quinas', senas: 'Senas',
  escalera: 'Escalera', full: 'Full', poker: 'Póker',
  grande1: 'Grande', grande2: '2.ª Grande',
}

/** Orden de la taquilla leída por filas: chicos | juegos | grandes. */
export const GRID: Box[] = ['balas', 'escalera', 'cuadras', 'tontos', 'full', 'quinas', 'trenes', 'poker', 'senas']
export const BELOW: Box[] = ['grande1', 'grande2']

export const LEVEL_LABEL: Record<number, string> = { 1: 'Fácil', 2: 'Medio', 3: 'Difícil' }
