import { useEffect, useState } from 'react'
import CreateClub from './CreateClub'
import Sidebar from './Sidebar'
import MobileNav from './MobileNav'
import MoreSheet from './MoreSheet'
import ActionBar from './ActionBar'
import TopBar from './TopBar'
import Dashboard from './Dashboard'
import StopScreen from './StopScreen'
import FinancesLive from './FinancesLive'
import Team from './Team'
import Standings from './Standings'
import Calendar from './Calendar'
import Stats from './Stats'
import { Board } from './Management'
import Market from './MarketPage'
import Academy from './AcademyPage'
import LegacyScreen from './LegacyScreen'
import type { Club } from './types'
import { ClubKitProvider } from './ClubKit'
import type { SectionId } from './sections'
import { MISSION_COST } from './config'
import type { InvestArea, Notice, NoticeOption } from './config'
import { SAVE_KEY, START_BUDGET, formatMoney } from './data'
import { DEFAULT_LEAGUE, isLeagueId } from './leagues'
import { GAME_KEY, advance, hasCompatibleSave, initialGame, loadGame, saveGame } from './game'
import type { GameState, ScoutOrder } from './game'
import { addUserPlayer, getUserSquad, removeUserPlayer, setUserAutoLineup, swapUserStarters } from './engine'
import type { Listing, MarketOffer } from './market'
import { bidRoll, buyBlocker, negotiationLockKey, quickBuyer, quickSalePrice, retainCost, retainSucceeds, sellBlocker, sellPlayer, sellYouth, signPlayer, walkRisk, walkSucceeds, youthSellBlocker } from './market'
import type { SimPlayer } from './players'
import { MAX_SQUAD } from './squads'
import type { Tactic } from './engine'
import { seasonExpenses, seasonIncome, total } from './finance'
import { europeFinalIncome } from './euroIncome'
import { Presentacion, Tutorial } from './VistaTutorial'
import { guardarTutorial, leerTutorial } from './pasosTutorial'

function loadClub(): Club | null {
  try {
    const raw = localStorage.getItem(SAVE_KEY)
    return raw ? (JSON.parse(raw) as Club) : null
  } catch {
    return null
  }
}

function persistClub(club: Club): void {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(club))
  } catch {
    // Si el navegador no deja guardar, el club igual se usa en esta sesión
  }
}

export default function App({ onExitToMenu }: { onExitToMenu?: () => void }) {
  // Si la partida guardada es de una versión vieja (el mundo cambió), el club arranca de cero con su presupuesto inicial
  const [club, setClub] = useState<Club | null>(() => {
    const saved = loadClub()
    return saved && !hasCompatibleSave() ? { ...saved, budget: START_BUDGET } : saved
  })
  // Si hay que crear una partida nueva (guardado viejo o dañado), se crea en la liga de tu club, no en España
  const clubLeague = club?.leagueId
  const [game, setGame] = useState<GameState>(() => loadGame(isLeagueId(clubLeague) ? clubLeague : undefined))
  const [section, setSection] = useState<SectionId>('inicio')
  const [moreOpen, setMoreOpen] = useState(false)
  const [tutorial, setTutorial] = useState<number | null>(leerTutorial)

  function cambiarTutorial(paso: number | null) {
    guardarTutorial(paso)
    setTutorial(paso)
    if (paso === null) {
      setSection('inicio')
      setMoreOpen(false)
    }
  }

  // Autoguardado: partida y club se guardan juntos después de cada cambio
  useEffect(() => {
    saveGame(game)
    if (club) persistClub(club)
  }, [game, club])

  // Al terminar la última temporada (TOTAL_SEASONS) se abre el legado
  useEffect(() => {
    if (game.finished) setSection('legado')
  }, [game.finished])

  function updateBudget(current: Club, delta: number) {
    const updated = { ...current, budget: current.budget + delta }
    persistClub(updated)
    setClub(updated)
  }

  function handleCreate(newClub: Club) {
    persistClub(newClub)
    setGame(initialGame(undefined, isLeagueId(newClub.leagueId) ? newClub.leagueId : DEFAULT_LEAGUE))
    setClub(newClub)
    cambiarTutorial(-1) // primero se presenta el asistente
  }

  function handleReset() {
    try {
      localStorage.removeItem(SAVE_KEY)
      localStorage.removeItem(GAME_KEY)
    } catch {
      // nada
    }
    setGame(initialGame())
    setSection('inicio')
    cambiarTutorial(null)
    setClub(null)
  }

  function handleImport(importedClub: Club, importedGame: GameState) {
    persistClub(importedClub)
    saveGame(importedGame)
    cambiarTutorial(null)
    setClub(importedClub)
    setGame(importedGame)
    setSection('inicio')
  }

  function handleSelect(id: SectionId) {
    setSection(id)
    window.scrollTo(0, 0)
  }

  function handleAnswer(notice: Notice, option: NoticeOption) {
    if (!club || game.answers[notice.id] !== undefined) return
    const planned = option.budget ?? 0
    if (planned < 0 && club.budget + planned < 0) return

    // Las opciones con riesgo (igualar a un club grande, convencer a quien quiere irse) se sortean con la semilla de la partida:
    // si el jugador no acepta, no se cobra nada y se va al terminar la temporada
    const accepted = option.chance === undefined || bidRoll(game, notice.id, option.id) < option.chance
    const cost = accepted ? planned : 0
    if (cost !== 0) updateBudget(club, cost)

    let league = game.league
    if (accepted && option.addPlayer) league = addUserPlayer(league, option.addPlayer)
    if (accepted && option.removePlayerId) league = removeUserPlayer(league, option.removePlayerId)
    // Lesión: el suplente elegido (o el mejor, si decide el entrenador) entra de titular por el lesionado
    if (notice.kind === 'lesion') {
      const squad = getUserSquad(league)
      const lesionado = squad.find((p) => p.id === notice.player?.id || notice.id.endsWith('-' + p.id))
      const elegido = option.id === 'auto' ? notice.options.find((o) => o.id.startsWith('sub-'))?.id : option.id
      if (lesionado && elegido) league = swapUserStarters(league, lesionado.id, elegido.replace('sub-', ''))
    }
    let leaving = game.leaving
    const leaver = accepted ? option.leaveAtEndId : option.failLeaveId
    if (leaver && !leaving.includes(leaver)) leaving = [...leaving, leaver]
    const note = accepted ? option.okNote : option.failNote

    setGame({
      ...game,
      league,
      leaving,
      answers: { ...game.answers, [notice.id]: option.id },
      notes: note ? { ...(game.notes ?? {}), [notice.id]: note } : game.notes,
    })
  }

  function handleInvest(area: InvestArea, level: number) {
    setGame({ ...game, investments: { ...game.investments, [area]: level } })
  }

  function handleScout(order: ScoutOrder) {
    if (!club || game.scoutOrder || club.budget < MISSION_COST) return
    updateBudget(club, -MISSION_COST)
    setGame({ ...game, scoutOrder: order })
  }

  function handleTactic(tactic: Tactic) {
    setGame({ ...game, tactic })
  }

  function handleSwap(idA: string, idB: string) {
    setGame({ ...game, league: swapUserStarters(game.league, idA, idB) })
  }

  function handleAutoLineup() {
    setGame({ ...game, league: setUserAutoLineup(game.league) })
  }

  /* ---------- Mercado ---------- */
  // Cierra el fichaje al precio que pactó la negociación
  function handleBuy(listing: Listing, price: number) {
    if (!club || buyBlocker(game, club.budget, listing, price) !== null) return
    const league = signPlayer(game, listing, price)
    if (!league) return
    updateBudget(club, -price)
    setGame({ ...game, league })
  }

  // El jugador rompió la negociación: no vuelve a negociar hasta la próxima ventana
  function handleBreakNegotiation(listing: Listing) {
    setGame({ ...game, negotiationLocks: [...(game.negotiationLocks ?? []), negotiationLockKey(game, listing)] })
  }

  function completeSale(player: SimPlayer, teamId: number, amount: number) {
    if (!club || sellBlocker(game, player) !== null) return
    updateBudget(club, amount)
    setGame({
      ...game,
      league: sellPlayer(game.league, player.id, teamId, amount),
      offers: game.offers.filter((o) => o.playerId !== player.id),
      leaving: game.leaving.filter((id) => id !== player.id),
    })
  }

  function handleSell(player: SimPlayer) {
    completeSale(player, quickBuyer(game, player.id).id, quickSalePrice(player))
  }

  function handleAcceptOffer(offer: MarketOffer) {
    const player = getUserSquad(game.league).find((p) => p.id === offer.playerId)
    if (player) completeSale(player, offer.teamId, offer.amount)
  }

  // Rechazar la oferta. Si es de un club grande y no le ofreces nada, el jugador puede forzar su salida:
  // se irá gratis al terminar la temporada (el riesgo se muestra antes en el botón).
  function handleRejectOffer(offer: MarketOffer): string {
    const player = getUserSquad(game.league).find((p) => p.id === offer.playerId)
    const offers = game.offers.filter((o) => o.id !== offer.id)
    if (!offer.big || !player) {
      setGame({ ...game, offers })
      return ''
    }
    if (walkSucceeds(game, offer) && !game.leaving.includes(player.id)) {
      setGame({ ...game, offers: offers.filter((o) => o.playerId !== player.id), leaving: [...game.leaving, player.id] })
      return `${player.name} se siente poco valorado y se marchará gratis al terminar la temporada.`
    }
    setGame({ ...game, offers })
    return `${player.name} acepta seguir en el club, de momento.`
  }

  // Contrarrestar la oferta de un club grande ofreciéndole más (prima de contrato). Devuelve el mensaje del resultado.
  // Si no acepta, no pagas nada, pero ese nivel de oferta ya no se puede repetir.
  function handleRetainOffer(offer: MarketOffer, level: number): string {
    const player = getUserSquad(game.league).find((p) => p.id === offer.playerId)
    if (!club || !player) return ''
    if ((offer.tried ?? []).includes(level)) return 'Ya le hiciste esa propuesta.'
    const cost = retainCost(offer, level)
    if (club.budget < cost) return 'No alcanza el presupuesto para esa prima.'
    if (!retainSucceeds(game, offer, level)) {
      setGame({ ...game, offers: game.offers.map((o) => (o.id === offer.id ? { ...o, tried: [...(o.tried ?? []), level] } : o)) })
      return `${player.name} rechaza tu propuesta: quiere irse a ${offer.teamName}.`
    }
    updateBudget(club, -cost)
    setGame({ ...game, offers: game.offers.filter((o) => o.playerId !== player.id) })
    return `${player.name} renueva y se queda (prima de ${formatMoney(cost)}).`
  }

  // Dejarlo ir sin cobrar: se marcha libre al terminar la temporada
  function handleLetGoOffer(offer: MarketOffer): string {
    const player = getUserSquad(game.league).find((p) => p.id === offer.playerId)
    if (!player) return ''
    setGame({
      ...game,
      offers: game.offers.filter((o) => o.playerId !== player.id),
      leaving: game.leaving.includes(player.id) ? game.leaving : [...game.leaving, player.id],
    })
    return `${player.name} se marchará gratis al terminar la temporada.`
  }

  /* ---------- Cantera ---------- */
  function handlePromote(player: SimPlayer) {
    if (getUserSquad(game.league).length >= MAX_SQUAD) return
    setGame({
      ...game,
      league: addUserPlayer(game.league, player),
      academy: game.academy.filter((p) => p.id !== player.id),
    })
  }

  function handleRelease(player: SimPlayer) {
    setGame({ ...game, academy: game.academy.filter((p) => p.id !== player.id) })
  }

  // Venta directa de un juvenil desde la Cantera (mismo precio y reglas de mercado que la venta directa)
  function handleSellYouth(player: SimPlayer) {
    if (!club || youthSellBlocker(game) !== null) return
    if (!game.academy.some((p) => p.id === player.id)) return
    const amount = quickSalePrice(player)
    const buyer = quickBuyer(game, player.id, player)
    updateBudget(club, amount)
    setGame({
      ...game,
      league: sellYouth(game.league, player, buyer.id, amount),
      academy: game.academy.filter((p) => p.id !== player.id),
    })
  }

  function handleContinue() {
    // Al salir del Cierre se aplica el balance de la temporada (con la posición final)
    if (club && game.eventId === null && game.baseStop === 'cierre') {
      const net = total(seasonIncome(game)) - total(seasonExpenses(game))
      updateBudget(club, net)
    }
    // Al terminar el torneo europeo se cobran las eliminatorias y el título (lo anterior ya entró con el balance del cierre)
    if (club && game.eventId === 'torneo') {
      const prize = total(europeFinalIncome(game))
      if (prize > 0) updateBudget(club, prize)
    }
    // La táctica está oculta por ahora: siempre se juega 'equilibrada'
    // grandes: la liga y las copas se detienen en los partidos grandes de tu club (previa, plan y resultado)
    setGame(advance(game.tactic === 'equilibrada' ? game : { ...game, tactic: 'equilibrada' }, Math.random, { grandes: true }))
    window.scrollTo(0, 0)
  }

  if (!club) return <CreateClub onCreate={handleCreate} onBack={onExitToMenu} />

  const liga = isLeagueId(club.leagueId) ? club.leagueId : DEFAULT_LEAGUE
  if (tutorial === -1) return <Presentacion liga={liga} club={club.name} onStart={() => cambiarTutorial(0)} />

  const pendingNotices = game.notices.filter((n) => game.answers[n.id] === undefined).length

  function renderSection(c: Club) {
    switch (section) {
      case 'inicio':
        return <Dashboard club={c} game={game} onGoTo={handleSelect} />
      case 'parada':
        return (
          <StopScreen
            club={c}
            game={game}
            onAnswer={handleAnswer}
            onContinue={handleContinue}
            onTactic={handleTactic}
            onGoTo={handleSelect}
            onGame={setGame}
          />
        )
      case 'equipo':
        return <Team club={c} league={game.league} onSwap={handleSwap} onAutoLineup={handleAutoLineup} />
      case 'tabla':
        return <Standings club={c} league={game.league} />
      case 'calendario':
        return <Calendar club={c} league={game.league} />
      case 'mercado':
        return (
          <Market
            club={c}
            game={game}
            onBuy={handleBuy}
            onBreakNegotiation={handleBreakNegotiation}
            onSell={handleSell}
            onAcceptOffer={handleAcceptOffer}
            onRejectOffer={handleRejectOffer}
            onRetainOffer={handleRetainOffer}
            onLetGoOffer={handleLetGoOffer}
          />
        )
      case 'cantera':
        return <Academy club={c} game={game} onPromote={handlePromote} onRelease={handleRelease} onSell={handleSellYouth} onScout={handleScout} />
      case 'finanzas':
        return <FinancesLive club={c} game={game} onInvest={handleInvest} />
      case 'directiva':
        return <Board club={c} />
      case 'estadisticas':
        return <Stats club={c} league={game.league} game={game} />
      case 'legado':
        return <LegacyScreen club={c} game={game} onImport={handleImport} onNewGame={handleReset} />
    }
  }

  return (
    <ClubKitProvider club={club} game={game}>
    <div className="app">
      <div className="main">
        <div className="head">
          <TopBar club={club} game={game} onBudget={() => handleSelect('finanzas')} onMenu={() => setMoreOpen(true)} />
          <Sidebar current={section} onSelect={handleSelect} onReset={handleReset} onMenu={onExitToMenu} />
        </div>
        <main className="content">{renderSection(club)}</main>
      </div>
      {/* Móvil: botón principal fijo sobre la barra inferior. En la Parada lo pone la propia pantalla (Simular/Continuar). */}
      {section !== 'parada' && (
        <ActionBar
          icon="🚩"
          label={game.finished ? 'Ver el legado' : pendingNotices > 0 ? `Ir a la parada (${pendingNotices})` : 'Ir a la parada'}
          onClick={() => handleSelect(game.finished ? 'legado' : 'parada')}
        />
      )}
      <MobileNav current={section} onSelect={handleSelect} />
      <MoreSheet open={moreOpen} onClose={() => setMoreOpen(false)} onSelect={handleSelect} onReset={handleReset} onMenu={onExitToMenu} />
      {tutorial !== null && <Tutorial liga={liga} paso={tutorial} seccion={section} onStep={cambiarTutorial} onIr={handleSelect} />}
    </div>
    </ClubKitProvider>
  )
}
