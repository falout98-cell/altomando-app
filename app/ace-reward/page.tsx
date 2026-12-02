"use client"
import { useState, useEffect } from 'react'
import { supabase } from '../../lib/supabase'

// Puntuaciones oficiales
const PTS_CHALLENGE = [
  { label: "-", value: 0 },
  { label: "1º (+15 CP)", value: 15 },
  { label: "2º (+12 CP)", value: 12 },
  { label: "3º/4º (+10 CP)", value: 10 },
  { label: "5º-8º (+8 CP)", value: 8 }
]

const PTS_CUP = [
  { label: "-", value: 0 },
  { label: "1º (+50 CP)", value: 50 },
  { label: "2º (+40 CP)", value: 40 },
  { label: "3º/4º (+32 CP)", value: 32 },
  { label: "5º-8º (+25 CP)", value: 25 }
]

const PTS_REGIONAL = [
  { label: "-", value: 0 },
  { label: "1º (+350 CP)", value: 350 },
  { label: "2º (+325 CP)", value: 325 },
  { label: "3º/4º (+300 CP)", value: 300 },
  { label: "5º-8º (+280 CP)", value: 280 },
  { label: "9º-16º (+200 CP)", value: 200 },
  { label: "17º-32º (+160 CP)", value: 160 },
  { label: "33º-64º (+120 CP)", value: 120 },
  { label: "65º-128º (+80 CP)", value: 80 },
  { label: "129º-256º (+60 CP)", value: 60 },
  { label: "257º-512º (+45 CP)", value: 45 },
  { label: "513º-1024º (+22 CP)", value: 22 }
]

export default function AceRewardPage() {
  const [jugadores, setJugadores] = useState<any[]>([])
  const [jugadorSeleccionado, setJugadorSeleccionado] = useState<any>(null)
  const [nombreLadderInput, setNombreLadderInput] = useState('')
  const [guardandoNombre, setGuardandoNombre] = useState(false)
  const [cargando, setCargando] = useState(true)
  const [sincronizando, setSincronizando] = useState(false)
  const [mensajeSync, setMensajeSync] = useState<{ tipo: 'ok' | 'error'; texto: string; detalle?: string } | null>(null)

  // 1. Cargar los datos desde Supabase al entrar
  useEffect(() => {
    cargarClasificacion()
  }, [])

  const cargarClasificacion = async () => {
    setCargando(true)
    const { data, error } = await supabase
      .from('ace_reward')
      .select('*')
      
    if (data) {
      setJugadores(data)
    } else if (error) {
      console.error("Error cargando expediente:", error)
    }
    setCargando(false)
  }

  // Abrir modal de jugador
  const abrirExpediente = (jugador: any) => {
    setJugadorSeleccionado(jugador)
    setNombreLadderInput(jugador.nombre_leaderboard || '')
  }

  // Guardar el nombre exacto con el que aparece en Play! Pokémon
  const guardarNombreLeaderboard = async () => {
    if (!jugadorSeleccionado) return
    setGuardandoNombre(true)
    const valorLimpio = nombreLadderInput.trim() || null

    const { error } = await supabase
      .from('ace_reward')
      .update({ nombre_leaderboard: valorLimpio })
      .eq('id', jugadorSeleccionado.id)

    if (!error) {
      const actualizado = { ...jugadorSeleccionado, nombre_leaderboard: valorLimpio }
      setJugadorSeleccionado(actualizado)
      setJugadores(jugadores.map(j => j.id === actualizado.id ? actualizado : j))
    } else {
      alert("Error guardando nombre del ladder: " + error.message)
    }
    setGuardandoNombre(false)
  }

  // Sincronización manual bajo demanda (usa la misma API que el cron diario)
  const ejecutarSincronizacion = async () => {
    setSincronizando(true)
    setMensajeSync(null)
    try {
      const res = await fetch('/api/sync-cp')
      const data = await res.json()

      if (!res.ok || !data.ok) {
        setMensajeSync({
          tipo: 'error',
          texto: data.error || 'Error al sincronizar con Play! Pokémon',
        })
      } else {
        await cargarClasificacion()
        const resumenNoEncontrados =
          data.noEncontrados?.length > 0
            ? `Sin coincidencia (${data.noEncontrados.length}): ${data.noEncontrados.join(', ')}`
            : 'Todos los entrenadores vinculados correctamente.'

        setMensajeSync({
          tipo: 'ok',
          texto: `Sincronizados ${data.actualizados?.length || 0} jugadores (${data.paginasLeidas} págs. leídas de España).`,
          detalle: resumenNoEncontrados,
        })
      }
    } catch (e: any) {
      setMensajeSync({
        tipo: 'error',
        texto: e?.message || 'Error de conexión al sincronizar',
      })
    }
    setSincronizando(false)
  }

  // Orden: Primero por CP Oficiales sincronizados; en empate, por total de slots; luego alfabético
  const jugadoresOrdenados = [...jugadores].sort((a, b) => {
    const cpA = a.cp_oficiales || 0
    const cpB = b.cp_oficiales || 0
    return cpB - cpA || b.total - a.total || a.nombre.localeCompare(b.nombre)
  })

  // Fecha de última sincronización (cogemos la más reciente de la tabla)
  const ultimaSyncFecha = jugadores
    .map(j => j.ultima_sincronizacion)
    .filter(Boolean)
    .sort()
    .reverse()[0]

  const recalcularTotal = (challenges: number[], cups: number[], regionales: number[]) => {
    const sumaCh = (challenges || []).reduce((a, b) => a + b, 0)
    const sumaCu = (cups || []).reduce((a, b) => a + b, 0)
    const sumaReg = (regionales || []).reduce((a, b) => a + b, 0)
    return sumaCh + sumaCu + sumaReg
  }

  // 2. Actualizar en pantalla y guardar en Supabase a la vez
  const actualizarPuntos = async (categoria: 'challenges' | 'cups' | 'regionales', index: number, valor: number) => {
    if (!jugadorSeleccionado) return

    const arrayPorDefecto = categoria === 'regionales' ? [0, 0, 0, 0, 0] : [0, 0, 0, 0];
    const datosActuales = jugadorSeleccionado[categoria] || arrayPorDefecto;
    
    const nuevosDatos = [...datosActuales]
    nuevosDatos[index] = valor
    
    let nuevoTotal = 0;
    if (categoria === 'challenges') {
      nuevoTotal = recalcularTotal(nuevosDatos, jugadorSeleccionado.cups, jugadorSeleccionado.regionales)
    } else if (categoria === 'cups') {
      nuevoTotal = recalcularTotal(jugadorSeleccionado.challenges, nuevosDatos, jugadorSeleccionado.regionales)
    } else {
      nuevoTotal = recalcularTotal(jugadorSeleccionado.challenges, jugadorSeleccionado.cups, nuevosDatos)
    }

    const jugadorActualizado = {
      ...jugadorSeleccionado,
      [categoria]: nuevosDatos,
      total: nuevoTotal
    }

    setJugadorSeleccionado(jugadorActualizado)
    setJugadores(jugadores.map(j => j.id === jugadorActualizado.id ? jugadorActualizado : j))

    const { error } = await supabase
      .from('ace_reward')
      .update({
        [categoria]: nuevosDatos,
        total: nuevoTotal
      })
      .eq('id', jugadorActualizado.id)

    if (error) {
      console.error("Error guardando los CP:", error)
    }
  }

  return (
    <div className="max-w-4xl mx-auto p-4 sm:p-6 lg:p-8">
      
      {/* Cabecera Ace Reward */}
      <div className="bg-gradient-to-r from-[#5B493B] to-[#3A2E25] rounded-2xl p-6 shadow-lg mb-6 text-center border-b-4 border-amber-500 relative overflow-hidden flex flex-col items-center">
        <div className="absolute -right-10 -top-10 w-40 h-40 bg-amber-500/20 rounded-full blur-3xl pointer-events-none"></div>
        <h1 className="text-3xl font-black text-[#F9F1DC] uppercase tracking-widest flex items-center justify-center gap-3 relative z-10">
          ⭐ Ace Reward
        </h1>
        <p className="text-[#BBAE9D] text-sm font-bold mt-2 uppercase tracking-wider relative z-10">
          Clasificación Oficial del Equipo
        </p>
      </div>

      {/* Barra de sincronización con Play! Pokémon */}
      <div className="bg-white rounded-2xl border-[2px] border-[#BBAE9D] p-4 mb-6 shadow-xs flex flex-col sm:flex-row items-center justify-between gap-3">
        <div className="text-center sm:text-left">
          <p className="text-xs font-black text-[#5B493B] uppercase tracking-wider">
            Sincronización Play! Pokémon (España • Masters)
          </p>
          <p className="text-[11px] font-medium text-gray-500 mt-0.5">
            {ultimaSyncFecha
              ? `Última actualización: ${new Date(ultimaSyncFecha).toLocaleString('es-ES', { dateStyle: 'short', timeStyle: 'short' })}`
              : 'Pulsa sincronizar para traer los CP oficiales del ladder.'}
          </p>
        </div>

        <button
          onClick={ejecutarSincronizacion}
          disabled={sincronizando}
          className="px-4 py-2 rounded-full text-xs font-black uppercase tracking-wider bg-[#F9F1DC] text-[#5B493B] border-2 border-[#5B493B] hover:bg-[#5B493B] hover:text-[#F9F1DC] transition cursor-pointer disabled:opacity-50 shrink-0"
        >
          {sincronizando ? '⏳ Sincronizando...' : '🔄 Sincronizar CP'}
        </button>
      </div>

      {/* Aviso de resultado tras sincronizar */}
      {mensajeSync && (
        <div
          className={`mb-6 p-4 rounded-xl border text-xs font-bold ${
            mensajeSync.tipo === 'ok'
              ? 'bg-green-50 border-green-300 text-green-800'
              : 'bg-red-50 border-red-300 text-red-700'
          }`}
        >
          <p>{mensajeSync.texto}</p>
          {mensajeSync.detalle && (
            <p className="text-[11px] font-medium mt-1 opacity-85">{mensajeSync.detalle}</p>
          )}
        </div>
      )}

      {cargando ? (
        <div className="flex justify-center items-center h-32 text-[#5B493B] font-bold animate-pulse">
          Accediendo a los archivos de Alto Mando...
        </div>
      ) : jugadores.length === 0 ? (
        <div className="bg-white rounded-2xl border-2 border-dashed border-[#BBAE9D] p-10 text-center shadow-sm">
          <p className="text-gray-500 font-medium">La clasificación está vacía. Registra a los entrenadores en la base de datos.</p>
        </div>
      ) : (
        /* Tabla de Clasificación */
        <div className="bg-white rounded-2xl border-[3px] border-[#BBAE9D] shadow-sm overflow-hidden">
          <div className="grid grid-cols-12 gap-2 sm:gap-4 p-4 bg-gray-50 border-b-2 border-[#BBAE9D] font-black text-[#5B493B] uppercase text-[11px] sm:text-sm tracking-wider">
            <div className="col-span-2 sm:col-span-1 text-center">Rango</div>
            <div className="col-span-6 sm:col-span-8">Entrenador</div>
            <div className="col-span-4 sm:col-span-3 text-center text-amber-600">CP Oficiales</div>
          </div>

          <div className="divide-y divide-gray-100">
            {jugadoresOrdenados.map((jugador, index) => (
              <div 
                key={jugador.id} 
                onClick={() => abrirExpediente(jugador)}
                className="grid grid-cols-12 gap-2 sm:gap-4 p-4 items-center hover:bg-[#F9F1DC]/50 cursor-pointer transition-colors group"
              >
                <div className="col-span-2 sm:col-span-1 text-center font-black text-gray-400 group-hover:text-[#5B493B]">
                  #{index + 1}
                </div>
                <div className="col-span-6 sm:col-span-8 min-w-0">
                  <span className="block font-bold text-gray-800 text-base sm:text-lg truncate">
                    {jugador.nombre}
                  </span>
                  {jugador.nombre_leaderboard ? (
                    <span className="block text-[10px] font-medium text-gray-400 truncate">
                      Ladder: {jugador.nombre_leaderboard}
                    </span>
                  ) : (
                    <span className="inline-block text-[9px] font-bold text-orange-600 bg-orange-50 px-1.5 py-0.5 rounded border border-orange-200 mt-0.5">
                      Vincular nombre
                    </span>
                  )}
                </div>
                <div className="col-span-4 sm:col-span-3 text-center">
                  <span className="inline-block whitespace-nowrap bg-amber-100 text-amber-800 px-2.5 sm:px-3 py-1 rounded-full font-black text-xs sm:text-sm border border-amber-300 shadow-2xs">
                    {jugador.cp_oficiales ?? 0} CP
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Modal del Expediente de Jugador */}
      {jugadorSeleccionado && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="bg-white rounded-2xl border-[3px] border-[#5B493B] shadow-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto animate-in fade-in zoom-in-95 duration-200 custom-scrollbar">
            
            {/* Cabecera del Modal */}
            <div className="sticky top-0 bg-white border-b-2 border-gray-100 p-5 flex justify-between items-center z-10">
              <div>
                <h3 className="text-xl font-black text-gray-900 uppercase tracking-wide">
                  Expediente: <span className="text-[#5B493B]">{jugadorSeleccionado.nombre}</span>
                </h3>
                <div className="flex flex-wrap gap-3 mt-1 text-xs sm:text-sm font-bold">
                  <span className="text-amber-600">CP Oficiales: {jugadorSeleccionado.cp_oficiales ?? 0} CP</span>
                  <span className="text-gray-300">•</span>
                  <span className="text-gray-500">Seguimiento Slots: {jugadorSeleccionado.total} CP</span>
                </div>
              </div>
              <button 
                onClick={() => setJugadorSeleccionado(null)} 
                className="w-10 h-10 bg-gray-100 rounded-full flex items-center justify-center text-gray-500 hover:bg-red-100 hover:text-red-600 font-bold text-xl transition-colors cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="p-6 space-y-8">

              {/* Vinculación con el Leaderboard oficial */}
              <div className="bg-amber-50/60 p-4 rounded-xl border border-amber-200">
                <label className="block text-xs font-black text-[#5B493B] uppercase tracking-wider mb-1">
                  🔗 Nombre exacto en el Leaderboard de Play! Pokémon
                </label>
                <p className="text-[11px] text-gray-500 mb-2.5">
                  Escribe cómo aparece este jugador en la web oficial (ej. <span className="font-bold">Jesus Perez De Haro</span> o <span className="font-bold">Jesus P.</span>).
                </p>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={nombreLadderInput}
                    onChange={(e) => setNombreLadderInput(e.target.value)}
                    placeholder="Nombre en el ranking oficial..."
                    className="flex-1 text-xs font-bold text-gray-800 bg-white px-3 py-2 rounded-lg border border-gray-300 outline-none focus:border-[#5B493B]"
                  />
                  <button
                    type="button"
                    onClick={guardarNombreLeaderboard}
                    disabled={guardandoNombre}
                    className="px-4 py-2 text-xs font-black text-white bg-[#5B493B] hover:bg-[#3A2E25] rounded-lg transition cursor-pointer disabled:opacity-50"
                  >
                    {guardandoNombre ? 'Guardando...' : 'Guardar vínculo'}
                  </button>
                </div>
              </div>
              
              {/* Sección Regionales */}
              <div>
                <h4 className="flex items-center gap-2 font-black text-purple-700 uppercase tracking-widest mb-4 border-b border-purple-200 pb-2">
                  🌍 Regional Championships (Top 5)
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {[0, 1, 2, 3, 4].map((slotIndex) => {
                    const valorActual = (jugadorSeleccionado.regionales || [0, 0, 0, 0, 0])[slotIndex];
                    return (
                      <div key={`regional-${slotIndex}`} className="bg-purple-50 p-3 rounded-xl border border-purple-100">
                        <label className="block text-[10px] font-bold text-purple-500 uppercase mb-2">Slot {slotIndex + 1}</label>
                        <select 
                          value={valorActual}
                          onChange={(e) => actualizarPuntos('regionales', slotIndex, Number(e.target.value))}
                          className="w-full text-xs font-bold text-gray-800 bg-white p-2 rounded-lg border border-gray-300 outline-none focus:border-purple-500 cursor-pointer shadow-sm"
                        >
                          {PTS_REGIONAL.map(opt => (
                            <option key={opt.value} value={opt.value}>{opt.label}</option>
                          ))}
                        </select>
                      </div>
                    )
                  })}
                </div>
              </div>

              {/* Sección Cups */}
              <div>
                <h4 className="flex items-center gap-2 font-black text-blue-600 uppercase tracking-widest mb-4 border-b border-blue-100 pb-2">
                  🏆 League Cups (Top 4)
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {[0, 1, 2, 3].map((slotIndex) => {
                    const valorActual = (jugadorSeleccionado.cups || [0, 0, 0, 0])[slotIndex];
                    return (
                      <div key={`cup-${slotIndex}`} className="bg-blue-50/50 p-3 rounded-xl border border-blue-100">
                        <label className="block text-xs font-bold text-blue-400 uppercase mb-2">Slot {slotIndex + 1}</label>
                        <select 
                          value={valorActual}
                          onChange={(e) => actualizarPuntos('cups', slotIndex, Number(e.target.value))}
                          className="w-full text-sm font-bold text-gray-800 bg-white p-2.5 rounded-lg border border-gray-300 outline-none focus:border-blue-500 cursor-pointer shadow-sm"
                        >
                          {PTS_CUP.map(opt => (
                            <option key={opt.value} value={opt.value}>{opt.label}</option>
                          ))}
                        </select>
                      </div>
                    )
                  })}
                </div>
              </div>

              {/* Sección Challenges */}
              <div>
                <h4 className="flex items-center gap-2 font-black text-[#5B493B] uppercase tracking-widest mb-4 border-b border-gray-200 pb-2">
                  ⚔️ League Challenges (Top 4)
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {[0, 1, 2, 3].map((slotIndex) => {
                    const valorActual = (jugadorSeleccionado.challenges || [0, 0, 0, 0])[slotIndex];
                    return (
                      <div key={`challenge-${slotIndex}`} className="bg-gray-50 p-3 rounded-xl border border-gray-200">
                        <label className="block text-xs font-bold text-gray-400 uppercase mb-2">Slot {slotIndex + 1}</label>
                        <select 
                          value={valorActual}
                          onChange={(e) => actualizarPuntos('challenges', slotIndex, Number(e.target.value))}
                          className="w-full text-sm font-bold text-gray-800 bg-white p-2.5 rounded-lg border border-gray-300 outline-none focus:border-[#5B493B] cursor-pointer shadow-sm"
                        >
                          {PTS_CHALLENGE.map(opt => (
                            <option key={opt.value} value={opt.value}>{opt.label}</option>
                          ))}
                        </select>
                      </div>
                    )
                  })}
                </div>
              </div>

            </div>

            <div className="sticky bottom-0 bg-gray-50 border-t border-gray-200 p-4 flex justify-end">
              <button 
                onClick={() => setJugadorSeleccionado(null)} 
                className="px-6 py-2.5 text-sm font-black text-white bg-[#5B493B] hover:bg-[#BBAE9D] rounded-xl transition shadow-sm cursor-pointer uppercase tracking-widest"
              >
                Cerrar Expediente
              </button>
            </div>

          </div>
        </div>
      )}
      
    </div>
  )
}