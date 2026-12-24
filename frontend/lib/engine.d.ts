export type Box =
  | 'balas' | 'tontos' | 'tricas' | 'cuadras' | 'quinas' | 'senas'
  | 'escalera' | 'full' | 'poker' | 'grande'
export type Mark = { pts: number; mano: boolean }
export type Card = Partial<Record<Box, Mark>>
export type Player = {
  id: string; name: string; isBot: boolean; level?: number
  card: Card; score: number; connected: boolean
}
export type Options = { dormida: boolean; alalay: boolean }
export type Game = {
  v: number
  status: 'lobby' | 'playing' | 'ended'
  options: Options
  players: Player[]
  turn: number; round: number; maxRounds: number
  dice: number[]; throws: number; rolled: boolean[]; flips: number[]
  rollId: number
  last: { playerId: string; box: Box; pts: number; mano: boolean } | null
  result: { winners: string[]; reason: 'dormida' | 'panza' | 'numeros' | 'puntos' } | null
}
export type Action =
  | { type: 'roll'; keep: boolean[] }
  | { type: 'flip'; i: number }
  | { type: 'score'; box: Box }
export type Result = { ok: true; game: Game } | { ok: false; error: string }

export const BOXES: Box[]
export const MAX_PLAYERS: number
export function opposite(v: number): number
export function boxPoints(dice: number[], box: Box, mano: boolean): number
export function newPlayer(p: { id: string; name: string; isBot?: boolean; level?: number }): Player
export function newGame(players?: Player[], options?: Partial<Options>): Game
export function start(game: Game): Game
export function apply(game: Game, action: Action, randomDie: () => number): Result
export function mustFlip(game: Game): boolean
export function isMano(game: Game): boolean
export function canScore(game: Game): boolean
export function canErase(game: Game): boolean
export function botAction(game: Game): Action
