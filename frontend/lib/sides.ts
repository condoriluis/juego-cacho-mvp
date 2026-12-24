import type { Game, Player } from './engine'

/** Cada bando de la mesa: un jugador, o una pareja con su taquilla compartida. */
export type Side = { id: string; team: number; name: string; members: Player[]; card: Player['card']; score: number }

export const joinNames = (names: string[]) => names.join(' y ')

export function sidesOf(game: Game): Side[] {
  const size = game.options.pairs ? 2 : 1
  const sides: Side[] = []
  for (let i = 0; i < game.players.length; i += size) {
    const members = game.players.slice(i, i + size)
    sides.push({ id: members[0].id, team: i / size, name: joinNames(members.map((p) => p.name)), members, card: members[0].card, score: members[0].score })
  }
  return sides
}
