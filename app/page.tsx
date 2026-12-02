"use client"
import { useState, useEffect } from 'react'
import { supabase } from '../lib/supabase'
import Link from 'next/link'

const calcularResultadoRonda = (resultadoBo3: string) => {
  const res = resultadoBo3 || "";
  const wins = (res.match(/W/g) || []).length;
  const losses = (res.match(/L/g) || []).length;
  const ties = (res.match(/T/g) || []).length;

  if (wins > losses) return 'W';
  if (losses > wins) return 'L';
  if (wins === losses && wins > 0) return 'T';
  if (ties > 0 && wins === 0 && losses === 0) return 'T';

  return null;
}

export default function CuartelPage() {
  const [usuario, setUsuario] = useState<any>(null)
  const [cargando, setCargando] = useState(true)

  // Datos de cada sección
  const [topAceReward, setTopAceReward] = useState<any[]>([])
  const [masActivo30d, setMasActivo30d] = useState<any>(null)
  const [mejorWinRate30d, setMejorWinRate30d] = useState<any>(null)
  const [topMazos30d, setTopMazos30d] = useState<any[]>([])
  const [proximosTorneos, setProximosTorneos] = useState<any[]>([])
  const [conteoVan, setConteoVan] = useState<Record<string, number>>({})

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      setUsuario(session?.user || null)
    })

    const { data: authListener } = supabase.auth.onAuthStateChange((_event, session) => {
      setUsuario(session?.user || null)
    })

    cargarDatosCuartel()

    return () => {
      authListener.subscription.unsubscribe()
    }
  }, [])

  const cargarDatosCuartel = async () => {
    setCargando(true)

    // Fechas límite (ventana móvil de los últimos 30 días)
    const hoy = new Date()
    const offset = hoy.getTimezoneOffset()
    const hoyLocal = new Date(hoy.getTime() - offset * 60 * 1000)
    const fechaHoyStr = hoyLocal.toISOString().split('T')[0]

    const hace30Dias = new Date(hoyLocal)
    hace30Dias.setDate(hace30Dias.getDate() - 30)
    const fecha30DiasStr = hace30Dias.toISOString().split('T')[0]

    // Consultas en paralelo a Supabase
    const [
      { data: dataAce },
      { data: dataJugadores },
      { data: dataTorneos },
      { data: dataRondas },
      { data: dataMazos },
      { data: dataAsistencias }
    ] = await Promise.all([
      supabase.from('ace_reward').select('*'),
      supabase.from('jugadores').select('id, nombre'),
      supabase.from('torneos').select('*'),
      supabase.from('rondas_torneo').select('torneo_id, jugador_id, resultado'),
      supabase.from('participaciones_mazos').select('torneo_id, jugador_id, slot, pokemon_principal'),
      supabase.from('asistencias').select('torneo_id, jugador_id, estado')
    ])

    // 1. Podio Ace Reward (Top 5 por CP Oficiales de la web)
    if (dataAce) {
      const ordenados = [...dataAce]
        .sort((a, b) => (b.cp_oficiales || 0) - (a.cp_oficiales || 0) || b.total - a.total || a.nombre.localeCompare(b.nombre))
        .slice(0, 5)
      setTopAceReward(ordenados)
    }

    const mapaNombres: Record<string, string> = {}
    if (dataJugadores) {
      dataJugadores.forEach((j: any) => {
        mapaNombres[j.id] = j.nombre
      })
    }

    if (dataTorneos) {
      // Torneos de los últimos 30 días
      const torneosRecientes = dataTorneos.filter(
        (t: any) => t.fecha && t.fecha >= fecha30DiasStr && t.fecha <= fechaHoyStr
      )
      const idsTorneosRecientes = new Set(torneosRecientes.map((t: any) => t.id))

      // 2. Estadísticas de jugadores en los últimos 30 días (por rondas registradas)
      if (dataRondas) {
        const stats30d: Record<string, { id: string; nombre: string; W: number; L: number; T: number; total: number }> = {}

        dataRondas.forEach((r: any) => {
          if (!idsTorneosRecientes.has(r.torneo_id)) return
          const dictamen = calcularResultadoRonda(r.resultado)
          if (!dictamen) return

          const jId = r.jugador_id
          if (!stats30d[jId]) {
            stats30d[jId] = {
              id: jId,
              nombre: mapaNombres[jId] || 'Entrenador',
              W: 0,
              L: 0,
              T: 0,
              total: 0
            }
          }

          stats30d[jId][dictamen]++
          stats30d[jId].total++
        })

        const listaStats = Object.values(stats30d)

        // Más activo (más partidas registradas en 30d)
        if (listaStats.length > 0) {
          const liderActividad = [...listaStats].sort(
            (a, b) => b.total - a.total || b.W - a.W || a.nombre.localeCompare(b.nombre)
          )[0]
          setMasActivo30d(liderActividad)
        }

        // Mayor porcentaje de victorias en 30d (mínimo 10 partidas)
        const elegiblesWR = listaStats.filter(j => j.total >= 10)
        if (elegiblesWR.length > 0) {
          const liderWR = [...elegiblesWR].sort((a, b) => {
            const wrA = a.W / a.total
            const wrB = b.W / b.total
            return wrB - wrA || b.total - a.total || a.nombre.localeCompare(b.nombre)
          })[0]

          setMejorWinRate30d({
            ...liderWR,
            winRate: Math.round((liderWR.W / liderWR.total) * 100)
          })
        } else {
          setMejorWinRate30d(null)
        }
      }

      // 3. Top 5 mazos más jugados en los últimos 30 días (combinando Slot 1 y Slot 2)
      if (dataMazos) {
        const vanSet = new Set(
          (dataAsistencias || [])
            .filter((a: any) => a.estado === 'Voy')
            .map((a: any) => `${a.torneo_id}__${a.jugador_id}`)
        )

        const participacionesPorJugadorTorneo: Record<string, { slot1: string; slot2: string }> = {}

        dataMazos.forEach((m: any) => {
          if (!idsTorneosRecientes.has(m.torneo_id)) return
          const clavePart = `${m.torneo_id}__${m.jugador_id}`
          if (vanSet.size > 0 && !vanSet.has(clavePart)) return

          if (!participacionesPorJugadorTorneo[clavePart]) {
            participacionesPorJugadorTorneo[clavePart] = { slot1: '', slot2: '' }
          }
          if (m.slot === 1) participacionesPorJugadorTorneo[clavePart].slot1 = (m.pokemon_principal || '').trim()
          if (m.slot === 2) participacionesPorJugadorTorneo[clavePart].slot2 = (m.pokemon_principal || '').trim()
        })

        const conteoMazos: Record<string, { poke1: string; poke2: string; count: number }> = {}

        Object.values(participacionesPorJugadorTorneo).forEach(({ slot1, slot2 }) => {
          const p1 = slot1 || slot2
          const p2 = slot1 && slot2 ? slot2 : ''
          if (!p1) return

          const key = `${p1.toLowerCase()}|${p2.toLowerCase()}`
          if (!conteoMazos[key]) {
            conteoMazos[key] = { poke1: p1, poke2: p2, count: 0 }
          }
          conteoMazos[key].count++
        })

        const rankingMazos = Object.values(conteoMazos)
          .sort((a, b) => b.count - a.count || a.poke1.localeCompare(b.poke1))
          .slice(0, 5)

        setTopMazos30d(rankingMazos)
      }

      // 4. Resumen de Próximos Torneos
      const futuros = dataTorneos
        .filter((t: any) => (t.fecha || '') >= fechaHoyStr)
        .sort((a: any, b: any) => new Date(a.fecha).getTime() - new Date(b.fecha).getTime())
        .slice(0, 4)

      setProximosTorneos(futuros)

      if (dataAsistencias) {
        const mapaVan: Record<string, number> = {}
        dataAsistencias.forEach((a: any) => {
          if (a.estado === 'Voy') {
            mapaVan[a.torneo_id] = (mapaVan[a.torneo_id] || 0) + 1
          }
        })
        setConteoVan(mapaVan)
      }
    }

    setCargando(false)
  }

  const cerrarSesion = async () => {
    await supabase.auth.signOut()
    window.location.reload()
  }

  const iniciarSesionGoogle = async () => {
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: window.location.origin,
      },
    })

    if (error) {
      alert("Error al iniciar sesión con Google: " + error.message)
    }
  }

  const obtenerSpriteUrl = (nombrePokemon: string) => {
    if (!nombrePokemon) return undefined
    const formatted = nombrePokemon.toLowerCase().trim().replace(/[^a-z0-9]/g, '')
    return `https://play.pokemonshowdown.com/sprites/gen5/${formatted}.png`
  }

  const obtenerColorTipo = (tipo: string) => {
    switch (tipo) {
      case 'Local': return 'bg-white text-gray-700 border border-gray-300'
      case 'Online': return 'bg-teal-600 text-white'
      case 'Challenge': return 'bg-[#5B493B] text-white'
      case 'Cup': return 'bg-blue-600 text-white'
      case 'Regional': return 'bg-purple-700 text-white'
      case 'Mundial': return 'bg-amber-500 text-white font-black shadow-sm'
      default: return 'bg-[#5B493B] text-white'
    }
  }

  const nombreEntrenador = usuario?.user_metadata?.full_name || usuario?.email?.split('@')[0] || "Invitado"
  const avatarEntrenador = usuario?.user_metadata?.avatar_url

  const primero = topAceReward[0]
  const segundo = topAceReward[1]
  const tercero = topAceReward[2]
  const cuartoYQuinto = topAceReward.slice(3, 5)

  return (
    <div className="max-w-5xl mx-auto p-4 sm:p-6 lg:p-8 space-y-6">
      
      {/* 1. BARRA COMPACTA DE BIENVENIDA Y LOGIN */}
      <div className="bg-white rounded-2xl border-[2px] border-[#5B493B] shadow-sm px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          {avatarEntrenador ? (
            <img src={avatarEntrenador} alt="Avatar" className="w-9 h-9 rounded-full object-cover border border-gray-300 shadow-xs" />
          ) : (
            <div className="w-9 h-9 bg-[#5B493B] text-[#F9F1DC] rounded-full flex items-center justify-center font-black text-sm uppercase shadow-xs">
              {nombreEntrenador.charAt(0)}
            </div>
          )}
          <div>
            <p className="text-sm sm:text-base font-black text-gray-800 leading-tight">
              Bienvenido, <span className="text-[#5B493B] capitalize">{nombreEntrenador}</span>
            </p>
            <p className="text-[10px] font-bold text-gray-400 uppercase tracking-wider">Cuartel General • Alto Mando</p>
          </div>
        </div>

        {usuario ? (
          <button
            onClick={cerrarSesion}
            className="text-xs font-bold text-gray-500 hover:text-red-600 bg-gray-50 hover:bg-red-50 px-3 py-1.5 rounded-lg border border-gray-200 transition cursor-pointer"
          >
            Cerrar sesión
          </button>
        ) : (
          <button
            onClick={iniciarSesionGoogle}
            className="text-xs font-black text-[#F9F1DC] bg-[#5B493B] hover:bg-[#3A2E25] px-4 py-2 rounded-lg shadow-xs transition cursor-pointer"
          >
            Iniciar sesión con Google
          </button>
        )}
      </div>

      {cargando ? (
        <div className="flex justify-center items-center h-48 text-[#5B493B] font-bold animate-pulse">
          Cargando datos del Cuartel...
        </div>
      ) : (
        <>
          {/* 2. PODIO ACE REWARD (TOP 3 + 4º Y 5º POR CP OFICIALES) */}
          <div className="bg-white rounded-2xl border-[2px] border-[#BBAE9D] shadow-sm p-5 sm:p-6">
            <div className="flex items-center justify-between mb-5 border-b border-gray-100 pb-3">
              <div>
                <h2 className="text-lg font-black text-[#5B493B] uppercase tracking-wider flex items-center gap-2">
                  <span>⭐</span> Podio Ace Reward
                </h2>
                <p className="text-[11px] font-bold text-gray-400 uppercase">Top 5 CP Oficiales</p>
              </div>
              <Link
                href="/ace-reward"
                className="text-xs font-black text-[#5B493B] bg-[#F9F1DC] hover:bg-[#5B493B] hover:text-[#F9F1DC] px-3 py-1.5 rounded-full border border-[#5B493B]/30 transition"
              >
                Ver tabla →
              </Link>
            </div>

            {topAceReward.length === 0 ? (
              <p className="text-xs text-gray-400 italic text-center py-4">Sin puntuaciones registradas aún.</p>
            ) : (
              <>
                {/* Podio visual Top 3 */}
                <div className="grid grid-cols-3 gap-2 sm:gap-4 items-end pt-2 pb-4">
                  {/* 2º Puesto (Izquierda) */}
                  <div className="flex flex-col items-center">
                    {segundo && (
                      <>
                        <span className="text-xs sm:text-sm font-black text-gray-700 text-center line-clamp-1 mb-1">
                          {segundo.nombre}
                        </span>
                        <span className="text-[10px] sm:text-xs font-black bg-gray-100 text-gray-600 px-2 py-0.5 rounded-full border border-gray-300 mb-2">
                          {segundo.cp_oficiales ?? 0} CP
                        </span>
                        <div className="w-full h-20 sm:h-24 bg-gradient-to-t from-gray-200 to-gray-100 border-2 border-gray-300 rounded-t-xl flex flex-col items-center justify-center shadow-inner">
                          <span className="text-lg sm:text-2xl font-black text-gray-500">2º</span>
                        </div>
                      </>
                    )}
                  </div>

                  {/* 1º Puesto (Centro, más alto) */}
                  <div className="flex flex-col items-center">
                    {primero && (
                      <>
                        <span className="text-base sm:text-lg mb-0.5">👑</span>
                        <span className="text-xs sm:text-base font-black text-[#5B493B] text-center line-clamp-1 mb-1">
                          {primero.nombre}
                        </span>
                        <span className="text-[10px] sm:text-xs font-black bg-amber-100 text-amber-800 px-2.5 py-0.5 rounded-full border border-amber-300 mb-2 shadow-xs">
                          {primero.cp_oficiales ?? 0} CP
                        </span>
                        <div className="w-full h-28 sm:h-32 bg-gradient-to-t from-amber-300/80 to-amber-100 border-2 border-amber-400 rounded-t-xl flex flex-col items-center justify-center shadow-sm">
                          <span className="text-2xl sm:text-3xl font-black text-amber-700">1º</span>
                        </div>
                      </>
                    )}
                  </div>

                  {/* 3º Puesto (Derecha) */}
                  <div className="flex flex-col items-center">
                    {tercero && (
                      <>
                        <span className="text-xs sm:text-sm font-black text-gray-700 text-center line-clamp-1 mb-1">
                          {tercero.nombre}
                        </span>
                        <span className="text-[10px] sm:text-xs font-black bg-orange-100 text-orange-800 px-2 py-0.5 rounded-full border border-orange-300 mb-2">
                          {tercero.cp_oficiales ?? 0} CP
                        </span>
                        <div className="w-full h-16 sm:h-20 bg-gradient-to-t from-orange-200/80 to-orange-100 border-2 border-orange-300 rounded-t-xl flex flex-col items-center justify-center shadow-inner">
                          <span className="text-lg sm:text-xl font-black text-orange-700">3º</span>
                        </div>
                      </>
                    )}
                  </div>
                </div>

                {/* Puestos 4º y 5º debajo */}
                {cuartoYQuinto.length > 0 && (
                  <div className="divide-y divide-gray-100 border-t border-gray-200 pt-2">
                    {cuartoYQuinto.map((jugador, idx) => (
                      <div key={jugador.id} className="flex items-center justify-between py-2.5 px-2">
                        <div className="flex items-center gap-3">
                          <span className="text-xs font-black text-gray-400 w-6">#{idx + 4}</span>
                          <span className="text-sm font-bold text-gray-700">{jugador.nombre}</span>
                        </div>
                        <span className="text-xs font-black bg-amber-50 text-amber-700 px-2.5 py-0.5 rounded-full border border-amber-200">
                          {jugador.cp_oficiales ?? 0} CP
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}
          </div>

          {/* 3. ESTADÍSTICAS ÚLTIMOS 30 DÍAS (MÁS ACTIVO Y MAYOR WIN RATE) */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Jugador más activo (30d) */}
            <div className="bg-white rounded-2xl border-[2px] border-[#BBAE9D] shadow-sm p-5 flex flex-col justify-between">
              <div className="flex items-center justify-between mb-3">
                <span className="text-xs font-black text-[#5B493B] uppercase tracking-wider">🔥 Más Activo</span>
                <span className="text-[10px] font-bold text-gray-400 bg-gray-100 px-2 py-0.5 rounded-full uppercase">Últimos 30 días</span>
              </div>

              {masActivo30d ? (
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <Link
                      href={`/equipo/${masActivo30d.id}`}
                      className="text-xl font-black text-gray-900 hover:text-[#5B493B] hover:underline transition"
                    >
                      {masActivo30d.nombre}
                    </Link>
                    <p className="text-xs font-bold text-gray-500 mt-1">
                      Récord: <span className="text-green-600">{masActivo30d.W}W</span> - <span className="text-red-500">{masActivo30d.L}L</span> - <span className="text-yellow-600">{masActivo30d.T}T</span>
                    </p>
                  </div>
                  <div className="bg-[#F9F1DC] border border-[#BBAE9D] rounded-xl px-3 py-2 text-center shrink-0">
                    <span className="block text-xl font-black text-[#5B493B] leading-none">{masActivo30d.total}</span>
                    <span className="text-[10px] font-black text-gray-500 uppercase">Partidas</span>
                  </div>
                </div>
              ) : (
                <p className="text-xs text-gray-400 italic py-2">Sin partidas registradas en los últimos 30 días.</p>
              )}
            </div>

            {/* Jugador con mayor Win Rate (30d, mín. 10 partidas) */}
            <div className="bg-white rounded-2xl border-[2px] border-[#BBAE9D] shadow-sm p-5 flex flex-col justify-between">
              <div className="flex items-center justify-between mb-3">
                <span className="text-xs font-black text-[#5B493B] uppercase tracking-wider">🎯 Mayor Win Rate</span>
                <span className="text-[10px] font-bold text-gray-400 bg-gray-100 px-2 py-0.5 rounded-full uppercase">30d • Mín. 10 partidas</span>
              </div>

              {mejorWinRate30d ? (
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <Link
                      href={`/equipo/${mejorWinRate30d.id}`}
                      className="text-xl font-black text-gray-900 hover:text-[#5B493B] hover:underline transition"
                    >
                      {mejorWinRate30d.nombre}
                    </Link>
                    <p className="text-xs font-bold text-gray-500 mt-1">
                      {mejorWinRate30d.W}W - {mejorWinRate30d.L}L - {mejorWinRate30d.T}T ({mejorWinRate30d.total} partidas)
                    </p>
                  </div>
                  <div className="bg-green-50 border border-green-300 rounded-xl px-3 py-2 text-center shrink-0">
                    <span className="block text-xl font-black text-green-700 leading-none">{mejorWinRate30d.winRate}%</span>
                    <span className="text-[10px] font-black text-green-600 uppercase">Win Rate</span>
                  </div>
                </div>
              ) : (
                <p className="text-xs text-gray-400 italic py-2">Nadie alcanza aún el mínimo de 10 partidas en los últimos 30 días.</p>
              )}
            </div>
          </div>

          {/* 4. TOP 5 MAZOS MÁS JUGADOS EN LOS ÚLTIMOS 30 DÍAS */}
          <div className="bg-white rounded-2xl border-[2px] border-[#BBAE9D] shadow-sm p-5 sm:p-6">
            <div className="flex items-center justify-between mb-4 border-b border-gray-100 pb-3">
              <div>
                <h2 className="text-lg font-black text-[#5B493B] uppercase tracking-wider flex items-center gap-2">
                  <span>🃏</span> Mazos más jugados
                </h2>
                <p className="text-[11px] font-bold text-gray-400 uppercase">Top 5 en los últimos 30 días</p>
              </div>
            </div>

            {topMazos30d.length === 0 ? (
              <p className="text-xs text-gray-400 italic text-center py-4">No hay mazos registrados en los últimos 30 días.</p>
            ) : (
              <div className="divide-y divide-gray-100">
                {topMazos30d.map((mazo, idx) => {
                  const sp1 = obtenerSpriteUrl(mazo.poke1)
                  const sp2 = obtenerSpriteUrl(mazo.poke2)

                  return (
                    <div key={idx} className="py-3 flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <span className="text-xs font-black text-gray-400 w-5 shrink-0">#{idx + 1}</span>
                        
                        {/* Sprites de los 2 slots */}
                        <div className="flex items-center gap-1 shrink-0">
                          <div className="w-9 h-9 bg-gray-50 border border-gray-200 rounded-lg flex items-center justify-center p-0.5">
                            {sp1 ? <img src={sp1} alt={mazo.poke1} className="w-full h-full object-contain" /> : <span className="text-[10px] text-gray-300">?</span>}
                          </div>
                          {mazo.poke2 && (
                            <div className="w-9 h-9 bg-gray-50 border border-gray-200 rounded-lg flex items-center justify-center p-0.5">
                              {sp2 ? <img src={sp2} alt={mazo.poke2} className="w-full h-full object-contain" /> : <span className="text-[10px] text-gray-300">?</span>}
                            </div>
                          )}
                        </div>

                        <span className="text-sm font-bold text-gray-800 capitalize truncate">
                          {mazo.poke1}{mazo.poke2 ? ` / ${mazo.poke2}` : ''}
                        </span>
                      </div>

                      <span className="text-xs font-black bg-[#F9F1DC] text-[#5B493B] px-3 py-1 rounded-full border border-[#BBAE9D] shrink-0">
                        {mazo.count} {mazo.count === 1 ? 'uso' : 'usos'}
                      </span>
                    </div>
                  )
                })}
              </div>
            )}
          </div>

          {/* 5. RESUMEN DE PRÓXIMOS TORNEOS */}
          <div className="bg-white rounded-2xl border-[2px] border-[#BBAE9D] shadow-sm p-5 sm:p-6">
            <div className="flex items-center justify-between mb-4 border-b border-gray-100 pb-3">
              <div>
                <h2 className="text-lg font-black text-[#5B493B] uppercase tracking-wider flex items-center gap-2">
                  <span>📅</span> Próximos Torneos
                </h2>
                <p className="text-[11px] font-bold text-gray-400 uppercase">Siguientes misiones programadas</p>
              </div>
              <Link
                href="/torneos"
                className="text-xs font-black text-[#5B493B] bg-[#F9F1DC] hover:bg-[#5B493B] hover:text-[#F9F1DC] px-3 py-1.5 rounded-full border border-[#5B493B]/30 transition"
              >
                Ir a Torneos →
              </Link>
            </div>

            {proximosTorneos.length === 0 ? (
              <p className="text-xs text-gray-400 italic text-center py-4">No hay torneos próximos programados.</p>
            ) : (
              <div className="divide-y divide-gray-100">
                {proximosTorneos.map((t) => (
                  <Link
                    key={t.id}
                    href="/torneos"
                    className="py-3 flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 hover:bg-gray-50 px-2 rounded-lg transition"
                  >
                    <div>
                      <h3 className="text-sm font-bold text-gray-800">{t.nombre}</h3>
                      <p className="text-xs font-medium text-gray-500 mt-0.5">
                        📅 {t.fecha} • {t.tipo === 'Online' ? '💻' : '📍'} {t.lugar}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] font-bold bg-green-100 text-green-700 px-2 py-0.5 rounded-md border border-green-300">
                        ✅ {conteoVan[t.id] || 0} van
                      </span>
                      <span className={`text-[10px] px-2.5 py-1 rounded-full font-bold uppercase tracking-wider ${obtenerColorTipo(t.tipo)}`}>
                        {t.tipo}
                      </span>
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  )
}