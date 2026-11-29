import React, { useState, useMemo } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Droplets, Thermometer, Radio, BellRing, RefreshCw } from 'lucide-react'
import { Header, Stat, Seg, ErrorBanner } from '../components/ui.jsx'
import { HistoryChart } from '../components/Charts.jsx'
import { useData } from '../data.jsx'
import { useSerie } from '../lib/hooks.js'
import { useThresholds } from '../settings.jsx'
import { fmt, fmtKg, fmtDate, timeAgo, deviceOnline, leituraDaSafra, statusDaSafra, derivarAlertas, variedadesDe, mesmaVariedade, canaisDeSafras } from '../lib/derive.js'

export function Onboarding({ semSensor, semSafra }) {
  return (
    <div className="card cta-card">
      <h2>{semSensor ? 'Cadastre seu primeiro sensor' : 'Cadastre sua primeira safra'}</h2>
      <p>{semSensor
        ? 'Informe o canal do ThingSpeak do seu ESP32. As leituras que o servidor já recebe desse canal passam a aparecer aqui.'
        : 'Com a safra cadastrada, o painel calcula a previsão de colheita a partir das leituras do seu sensor.'}</p>
      <Link to={semSensor ? '/sensores/novo' : '/safras/nova'} className="btn primary">{semSensor ? 'Adicionar sensor' : 'Nova safra'}</Link>
    </div>
  )
}

// Filtro por tipo de uva (variedade), compartilhado entre Dashboard e Safras
export function FiltroVariedade({ safras, value, onChange }) {
  const vars = variedadesDe(safras)
  if (vars.length < 2 && !value) return null
  return (
    <select className="input" style={{width:200}} aria-label="Filtrar por tipo de uva" value={value} onChange={e=>onChange(e.target.value)}>
      <option value="">Todas as uvas</option>
      {vars.map(v=><option key={v} value={v}>{v}</option>)}
    </select>
  )
}

export default function Dashboard(){
  const [range,setRange]=useState('24h')
  const [pick,setPick]=useState('')
  const nav=useNavigate()
  const { th } = useThresholds()
  const { safras: todas, dispositivos, ultimas, loading, error, syncedAt, reload, variedade, setVariedade } = useData()

  const safras = todas.filter(s=>mesmaVariedade(s,variedade))
  const ativas = safras.filter(s=>s.status==='ativa')
  const safraGraf = ativas.find(s=>s._id===pick) || ativas[0]
  const { rows, loading: loadingSerie } = useSerie(safraGraf?.canalId || '', range)

  const now = Date.now()
  // Com filtro de uva, os indicadores consideram só os sensores das safras filtradas
  const devs = useMemo(()=>{
    if(!variedade) return dispositivos
    const canais = new Set(canaisDeSafras(safras, dispositivos))
    return dispositivos.filter(d=>canais.has(d.canalId))
  },[dispositivos, safras, variedade])
  const calc = useMemo(()=>{
    const online = devs.filter(d=>deviceOnline(d, ultimas[d.canalId], now))
    const leituras = online.map(d=>ultimas[d.canalId])
    const media = k => { const v = leituras.map(l=>l[k]).filter(x=>x!=null); return v.length ? v.reduce((a,b)=>a+b,0)/v.length : null }
    return { online: online.length, solo: media('umidadeSolo'), temp: media('temperatura'), ar: media('umidadeAr') }
  },[devs, ultimas]) // eslint-disable-line
  const alertas = derivarAlertas(safras, devs, ultimas, th)

  const comPrevisao = ativas.filter(s=>s.previsao?.kgEstimado!=null)
    .sort((a,b)=>b.previsao.kgEstimado-a.previsao.kgEstimado)
  const totalKg = comPrevisao.reduce((a,s)=>a+s.previsao.kgEstimado,0)
  const proxima = comPrevisao.filter(s=>s.previsao.dataColheitaPrevista)
    .sort((a,b)=>new Date(a.previsao.dataColheitaPrevista)-new Date(b.previsao.dataColheitaPrevista))[0]
  const semPrevisao = ativas.filter(s=>s.previsao?.kgEstimado==null)

  if (loading) return <><Header title="Dashboard" sub="Carregando dados…"/><div className="card"><div className="skeleton" style={{height:120}}/></div></>

  return (
    <>
      <Header title="Dashboard" sub={`${safras.length} safra(s)${variedade?` de ${variedade}`:''} · ${devs.length} sensor(es)`}>
        <FiltroVariedade safras={todas} value={variedade} onChange={setVariedade}/>
        <button className="chip off" style={{border:0,cursor:'pointer'}} onClick={reload} title="Atualizar agora"><RefreshCw size={13}/>{syncedAt?`Sincronizado ${timeAgo(syncedAt).replace('agora há pouco','agora')}`:'Sincronizar'}</button>
      </Header>
      <ErrorBanner error={error} onRetry={reload}/>

      {dispositivos.length===0 && <Onboarding semSensor/>}
      {dispositivos.length>0 && todas.length===0 && <Onboarding semSafra/>}
      {todas.length>0 && safras.length===0 && <div className="card empty">Nenhuma safra de {variedade}. <button className="link-btn" onClick={()=>setVariedade('')}>Mostrar todas</button></div>}

      {ativas.length>0 && (
        <section className="card hero-forecast" aria-label="Previsão de colheita">
          <div className="row between wrap" style={{alignItems:'flex-end',gap:16}}>
            <div>
              <div className="eyebrow">Previsão de colheita{variedade?` · ${variedade}`:''}</div>
              <div className="total">{comPrevisao.length?fmtKg(totalKg):'—'}<small>kg</small></div>
              <div className="meta">
                {comPrevisao.length
                  ? <>{comPrevisao.length} de {ativas.length} safra(s) ativa(s) com previsão{proxima&&<> · colheita mais próxima: <b>{fmtDate(proxima.previsao.dataColheitaPrevista)}</b> ({proxima.nome})</>}</>
                  : 'Ainda não há leituras suficientes para estimar a colheita.'}
              </div>
            </div>
          </div>
          <div className="fc-grid">
            {comPrevisao.map(s=>{ const p=s.previsao; return (
              <Link to={`/safras/${s._id}`} className="fc-card" key={s._id}>
                <div className="nm">{s.nome}</div><div className="sm">{s.variedade} · {fmt(s.areaHa,2)} ha</div>
                <div className="kg">{fmtKg(p.kgEstimado)}<small>kg</small></div>
                <div className="share" aria-hidden="true"><i style={{width:Math.max(4,p.kgEstimado/totalKg*100)+'%'}}/></div>
                <div className="sm">{p.dataColheitaPrevista?`colheita ~ ${fmtDate(p.dataColheitaPrevista)}`:'data indefinida'} · {fmtKg(p.kgEstimado/s.areaHa)} kg/ha</div>
                <div style={{marginTop:6}}><span className={`conf ${p.confiabilidade}`}>confiabilidade {p.confiabilidade}</span></div>
              </Link>)})}
            {semPrevisao.map(s=>(
              <Link to={`/safras/${s._id}`} className="fc-card" key={s._id} style={{opacity:.8}}>
                <div className="nm">{s.nome}</div><div className="sm">{s.variedade} · {fmt(s.areaHa,2)} ha</div>
                <div className="sm" style={{marginTop:10}}>{s.previsaoErro||'Sem previsão'}</div>
              </Link>))}
          </div>
        </section>
      )}

      {dispositivos.length>0 && <>
      <div className="grid g4 mt">
        <Stat icon={Droplets} label="Umidade média do solo" value={fmt(calc.solo)} unit={calc.solo!=null?'%':''} note="média dos sensores online"/>
        <Stat icon={Thermometer} label="Temperatura média" value={fmt(calc.temp)} unit={calc.temp!=null?'°C':''} note={calc.ar!=null?`umidade do ar ${fmt(calc.ar)}%`:'média dos sensores online'}/>
        <Stat icon={Radio} label="Sensores online" value={`${calc.online}/${devs.length}`} note={`${devs.length-calc.online} offline`}/>
        <Stat icon={BellRing} label="Alertas abertos" value={alertas.length} note={`${alertas.filter(a=>a.level==='crit').length} críticos`}/>
      </div>

      {safras.length>0 && <div className="grid g-main mt">
        <div className="card">
          <div className="row between mb wrap">
            <h2>Histórico{safraGraf?` — ${safraGraf.nome}`:''}</h2>
            <div className="row wrap">
              {ativas.length>1&&<select className="input" style={{width:190}} aria-label="Safra do gráfico" value={safraGraf?._id||''} onChange={e=>setPick(e.target.value)}>{ativas.map(s=><option key={s._id} value={s._id}>{s.nome}</option>)}</select>}
              <Seg value={range} onChange={setRange} options={['24h','7d','30d']}/>
            </div>
          </div>
          {loadingSerie?<div className="skeleton" style={{height:240}}/>:<HistoryChart data={rows} th={th}/>}
        </div>
        <div className="card">
          <h2 className="mb">Safras agora</h2>
          <div className="map" aria-label="Situação das safras">
            {safras.map(s=>{ const l=leituraDaSafra(s,dispositivos,ultimas); const st=statusDaSafra(s,dispositivos,ultimas,th); return (
              <div key={s._id} className={`plot-tile ${st}`} onClick={()=>nav(`/safras/${s._id}`)} role="link" tabIndex={0} onKeyDown={e=>e.key==='Enter'&&nav(`/safras/${s._id}`)}>
                <span>{s.nome}</span><b>{st==='off'?'offline':fmt(l?.umidadeSolo)+'%'}</b><span style={{opacity:.9}}>{s.variedade}</span>
              </div>)})}
          </div>
          <div className="legend"><span><i className="dot ok"/>Normal</span><span><i className="dot warn"/>Atenção</span><span><i className="dot crit"/>Crítico</span><span><i className="dot off"/>Offline</span></div>
        </div>
      </div>}

      <div className="card mt">
        <div className="row between"><h2>Últimos alertas</h2><Link to="/alertas" className="btn sm">Ver todos</Link></div>
        {alertas.length===0 && <div className="empty">Tudo dentro das faixas que você definiu. 🍇</div>}
        {alertas.slice(0,4).map(a=>(
          <div className="list-item" key={a.id}>
            <i className={`dot ${a.level}`}/>
            <div style={{flex:1}}><b>{a.type}</b>{a.safra&&<span className="muted"> · {a.safra}</span>}<div className="muted" style={{fontSize:13.5}}>{a.msg}</div></div>
            <span className="muted" style={{fontSize:13,whiteSpace:'nowrap'}}>{a.quando?timeAgo(a.quando):''}</span>
          </div>))}
      </div></>}
    </>
  )
}
