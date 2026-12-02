import { NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'

export const dynamic = 'force-dynamic'

const LEADERBOARD_BASE_URL =
  'https://api.play.pokemon.com/services/spar/leaderboards/?product=tcg&region=ES&region_type=country&division=masters&period=1c13d02f09f3f0713f7e41986bef2f36&page_size=200&point_type=championship&sort_by=ranking_order:asc'

// Normaliza texto (quita tildes, espacios extra y pasa a minúsculas)
function normalizarNombre(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase()
}

export async function GET() {
  try {
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!
    const supabaseKey =
      process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
    const supabase = createClient(supabaseUrl, supabaseKey)

    // 1. Descargar todas las páginas del leaderboard oficial de España
    const mapaLadder = new Map<string, { cp: number; rank: number; displayName: string }>()
    let page = 1
    let paginasLeidas = 0
    const MAX_PAGINAS = 30 // Límite de seguridad (hasta 6.000 jugadores)

    while (page <= MAX_PAGINAS) {
      const res = await fetch(`${LEADERBOARD_BASE_URL}&page=${page}`, {
        headers: {
          Accept: 'application/json',
          'User-Agent': 'Mozilla/5.0 (compatible; AltoMandoSync/1.0)',
        },
        cache: 'no-store',
      })

      if (!res.ok) {
        throw new Error(`Error al consultar Play! Pokémon (página ${page}): HTTP ${res.status}`)
      }

      const data = await res.json()
      const results = Array.isArray(data.results) ? data.results : []
      paginasLeidas++

      for (const item of results) {
        if (!item.display_name) continue
        const clave = normalizarNombre(item.display_name)
        // Guardamos la primera coincidencia (la de mayor rango si hubiera homónimos)
        if (!mapaLadder.has(clave)) {
          mapaLadder.set(clave, {
            cp: Number(item.primary_point_total) || 0,
            rank: Number(item.rank) || 0,
            displayName: item.display_name,
          })
        }
      }

      if (results.length < 200) {
        break
      }
      page++
    }

    // 2. Leer los jugadores registrados en ace_reward
    const { data: jugadores, error: errorSelect } = await supabase
      .from('ace_reward')
      .select('id, nombre, nombre_leaderboard')

    if (errorSelect) {
      throw new Error(`Error leyendo ace_reward: ${errorSelect.message}`)
    }

    const ahoraIso = new Date().toISOString()
    const actualizados: { nombre: string; ladder: string; cp: number }[] = []
    const noEncontrados: string[] = []

    // 3. Cruzar datos y actualizar Supabase
    for (const jugador of jugadores || []) {
      const nombreBusqueda = (jugador.nombre_leaderboard || jugador.nombre || '').trim()
      if (!nombreBusqueda) continue

      const claveJugador = normalizarNombre(nombreBusqueda)
      const coincidencia = mapaLadder.get(claveJugador)

      if (coincidencia) {
        const { error: errorUpdate } = await supabase
          .from('ace_reward')
          .update({
            cp_oficiales: coincidencia.cp,
            ultima_sincronizacion: ahoraIso,
          })
          .eq('id', jugador.id)

        if (!errorUpdate) {
          actualizados.push({
            nombre: jugador.nombre,
            ladder: coincidencia.displayName,
            cp: coincidencia.cp,
          })
        }
      } else {
        noEncontrados.push(`${jugador.nombre} (buscado como "${nombreBusqueda}")`)
      }
    }

    return NextResponse.json({
      ok: true,
      paginasLeidas,
      totalJugadoresLadder: mapaLadder.size,
      actualizados,
      noEncontrados,
      fecha: ahoraIso,
    })
  } catch (err: any) {
    console.error('Error en /api/sync-cp:', err)
    return NextResponse.json(
      { ok: false, error: err?.message || 'Error interno al sincronizar' },
      { status: 500 }
    )
  }
}