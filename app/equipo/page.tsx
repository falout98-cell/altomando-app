"use client"
import { useState, useEffect } from 'react'
import { supabase } from '../../lib/supabase'
import Link from 'next/link'

export default function RosterPage() {
  const [jugadores, setJugadores] = useState<any[]>([])
  const [statsPorJugador, setStatsPorJugador] = useState<Record<string, { W: number; L: number; T: number; wr: number }>>({})
  const [mainPorJugador, setMainPorJugador] = useState<Record<string, string>>({})
  const [cargando, setCargando] = useState(true)

  useEffect(() => {
    cargarRoster()
  }, [])

  const cargarRoster = async () => {
    setCargando(true)

    const [
      { data: dataJugadores },
      { data: dataRondas },
      { data: dataMazos }
    ] = await Promise.all([
      supabase.from('jugadores').select('*').order('nombre'),
      supabase.from('rondas_torneo').select('jugador_id, resultado'),
      supabase.from('participaciones_mazos').select('jugador_id, slot, pokemon_principal')
    ])

    if (dataJugadores) {
      setJugadores(dataJugadores)
    }

    // Calcular récord global (juegos individuales) y Win Rate por jugador
    const mapaStats: Record<string, { W: number; L: number; T: number; wr: number }> = {}
    if (dataRondas) {
      dataRondas.forEach((r: any) => {
        const res = r.resultado || ''
        const w = (res.match(/W/g) || []).length
        const l = (res.match(/L/g) || []).length
        const t = (res.match(/T/g) || []).length

        if (!mapaStats[r.jugador_id]) {
          mapaStats[r.jugador_id] = { W: 0, L: 0, T: 0, wr: 0 }
        }
        mapaStats[r.jugador_id].W += w
        mapaStats[r.jugador_id].L += l
        mapaStats[r.jugador_id].T += t
      })

      Object.keys(mapaStats).forEach((id) => {
        const s = mapaStats[id]
        const total = s.W + s.L + s.T
        s.wr = total > 0 ? Math.round((s.W / total) * 100) : 0
      })
    }
    setStatsPorJugador(mapaStats)

    // Calcular Pokémon Main (más usado en Slot 1, o Slot 2 si no hay Slot 1)
    const mapaMains: Record<string, string> = {}
    if (dataMazos) {
      const conteo: Record<string, Record<string, number>> = {}

      dataMazos.forEach((m: any) => {
        const poke = (m.pokemon_principal || '').trim()
        if (!poke) return
        if (!conteo[m.jugador_id]) conteo[m.jugador_id] = {}
        const peso = m.slot === 1 ? 2 : 1
        conteo[m.jugador_id][poke] = (conteo[m.jugador_id][poke] || 0) + peso
      })

      Object.keys(conteo).forEach((id) => {
        const entradas = Object.entries(conteo[id]).sort((a, b) => b[1] - a[1])
        if (entradas.length > 0) {
          mapaMains[id] = entradas[0][0]
        }
      })
    }
    setMainPorJugador(mapaMains)

    setCargando(false)
  }

  const obtenerSpriteUrl = (nombrePokemon: string) => {
    if (!nombrePokemon) return undefined
    const formatted = nombrePokemon.toLowerCase().trim().replace(/[^a-z0-9]/g, '')
    return `https://play.pokemonshowdown.com/sprites/gen5/${formatted}.png`
  }

  return (
    <div className="max-w-6xl mx-auto p-3 sm:p-6 lg:p-8">
      
      {/* Cabecera */}
      <div className="mb-5 pb-3 border-b-2 border-[#5B493B]">
        <h1 className="text-2xl sm:text-3xl font-black text-[#5B493B] uppercase tracking-wider">
          Alto Mando
        </h1>
        <p className="text-xs sm:text-sm font-bold text-gray-500 mt-0.5">
          Roster Oficial y Estadísticas Globales
        </p>
      </div>

      {cargando ? (
        <div className="flex justify-center items-center h-40 text-[#5B493B] font-bold animate-pulse">
          Cargando plantilla...
        </div>
      ) : jugadores.length === 0 ? (
        <div className="bg-white rounded-2xl border-2 border-dashed border-[#BBAE9D] p-8 text-center">
          <p className="text-gray-500 font-medium text-sm">No hay jugadores registrados en el roster.</p>
        </div>
      ) : (
        /* Cuadrícula compacta: 2 columnas en móvil, 3 en tablet, 4 en PC */
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5 sm:gap-4">
          {jugadores.map((jugador) => {
            const stats = statsPorJugador[jugador.id] || { W: 0, L: 0, T: 0, wr: 0 }
            const mainPoke = mainPorJugador[jugador.id] || ''
            const spriteUrl = obtenerSpriteUrl(mainPoke)

            return (
              <Link
                key={jugador.id}
                href={`/equipo/${jugador.id}`}
                className="bg-white rounded-2xl border-2 border-[#BBAE9D] hover:border-[#5B493B] p-3 sm:p-4 shadow-xs hover:shadow-md transition-all flex flex-col items-center justify-between text-center group"
              >
                {/* Avatar / Sprite Main */}
                <div className="flex flex-col items-center w-full">
                  <div className="relative flex flex-col items-center">
                    <div
                      className={`w-12 h-12 sm:w-16 sm:h-16 rounded-full flex items-center justify-center border-2 overflow-hidden ${
                        mainPoke
                          ? 'bg-[#F9F1DC]/70 border-amber-300'
                          : 'bg-gray-100 border-gray-200'
                      }`}
                    >
                      {spriteUrl ? (
                        <>
                          <img
                            src={spriteUrl}
                            alt={mainPoke}
                            className="w-10 h-10 sm:w-14 sm:h-14 object-contain group-hover:scale-110 transition-transform"
                            onError={(e) => {
                              e.currentTarget.style.display = 'none'
                              const fallback = e.currentTarget.nextElementSibling
                              if (fallback) fallback.classList.remove('hidden')
                            }}
                          />
                          <span className="hidden font-black text-base sm:text-xl text-gray-500 uppercase">
                            {jugador.nombre.charAt(0)}
                          </span>
                        </>
                      ) : (
                        <span className="font-black text-base sm:text-xl text-gray-500 uppercase">
                          {jugador.nombre.charAt(0)}
                        </span>
                      )}
                    </div>

                    {mainPoke && (
                      <span className="-mt-2 px-1.5 py-0.5 rounded-full bg-[#5B493B] text-[#F9F1DC] text-[8px] font-black uppercase tracking-widest shadow-2xs">
                        MAIN
                      </span>
                    )}
                  </div>

                  {/* Nombre y arquetipo */}
                  <h2 className="font-black text-gray-900 text-xs sm:text-base leading-tight mt-2 line-clamp-1 w-full group-hover:text-[#5B493B] transition-colors">
                    {jugador.nombre}
                  </h2>
                  <p className="text-[9px] sm:text-[10px] font-bold text-gray-400 uppercase tracking-wider mt-0.5 line-clamp-1 w-full">
                    {mainPoke ? `${mainPoke} Player` : 'Entrenador'}
                  </p>
                </div>

                {/* Bloque compacto de Win Rate y W/L/T */}
                <div className="w-full mt-2.5 pt-2 border-t border-gray-100">
                  <div className="flex items-center justify-between text-[9px] sm:text-[10px] font-black mb-1.5 px-0.5">
                    <span className="text-gray-400 uppercase">Récord</span>
                    <span className="text-[#5B493B] bg-[#F9F1DC] px-1.5 py-0.5 rounded">
                      {stats.wr}% WR
                    </span>
                  </div>

                  <div className="grid grid-cols-3 gap-1">
                    <div className="bg-green-50 border border-green-200 rounded-lg py-1">
                      <span className="block text-[8px] font-black text-green-700 leading-none">W</span>
                      <span className="block text-xs sm:text-sm font-black text-green-800 mt-0.5 leading-none">
                        {stats.W}
                      </span>
                    </div>
                    <div className="bg-red-50 border border-red-200 rounded-lg py-1">
                      <span className="block text-[8px] font-black text-red-700 leading-none">L</span>
                      <span className="block text-xs sm:text-sm font-black text-red-800 mt-0.5 leading-none">
                        {stats.L}
                      </span>
                    </div>
                    <div className="bg-amber-50 border border-amber-200 rounded-lg py-1">
                      <span className="block text-[8px] font-black text-amber-700 leading-none">T</span>
                      <span className="block text-xs sm:text-sm font-black text-amber-800 mt-0.5 leading-none">
                        {stats.T}
                      </span>
                    </div>
                  </div>

                  <span className="block text-[9px] font-black text-gray-400 group-hover:text-[#5B493B] uppercase tracking-wider mt-2 transition-colors">
                    Ver perfil →
                  </span>
                </div>
              </Link>
            )
          })}
        </div>
      )}
    </div>
  )
}