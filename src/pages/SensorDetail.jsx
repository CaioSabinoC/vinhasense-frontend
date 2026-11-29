import React, { useState } from 'react'
import { useParams, Link, useNavigate } from 'react-router-dom'
import { Header, Chip } from '../components/ui.jsx'
import { useData } from '../data.jsx'
import { useAsync } from '../lib/hooks.js'
import { api } from '../lib/api.js'
import { fmt, fmtDateTime, timeAgo, deviceStatus } from '../lib/derive.js'

// % de umidade a partir do valor bruto (mesma conta do servidor); funciona para sensor capacitivo e resistivo
const pctDe = (bruto, seco, molhado) => (bruto == null || seco == null || molhado == null || seco === molhado) ? null
  : Math.min(100, Math.max(0, (seco - bruto) / (seco - molhado) * 100))

function useAcao() {
  const [msg, setMsg] = useState(null) // { ok, texto }
  const [busy, setBusy] = useState(false)
  const run = async (fn, okTexto) => {
    setBusy(true); setMsg(null)
    try { const r = await fn(); setMsg({ ok: true, texto: typeof okTexto === 'function' ? okTexto(r) : okTexto }); return r }
    catch (x) { setMsg({ ok: false, texto: x.message }) }
    finally { setBusy(false) }
  }
  return { msg, busy, run }
}
const Msg = ({ msg }) => msg ? <p className={msg.ok ? 'sub' : 'form-err'} role={msg.ok ? 'status' : 'alert'} style={{ marginTop: 10 }}>{msg.texto}</p> : null

function Calibracao({ d, leitura, reload }) {
  const c = d.calibracao || {}
  const [seco, setSeco] = useState(c.seco ?? '')
  const [molhado, setMolhado] = useState(c.molhado ?? '')
  const [recalc, setRecalc] = useState(true)
  const a = useAcao()
  const url = `/dispositivos/${d._id}/calibracao`
  const completa = c.seco != null && c.molhado != null
  const bruto = leitura?.umidadeSoloBruta
  const pct = pctDe(bruto, Number(seco), Number(molhado))

  const capturar = ponto => a.run(async () => {
    const r = await api(`${url}/capturar`, { method: 'POST', body: { ponto } })
    await reload()
    if (ponto === 'seco') setSeco(r.calibracao.seco); else setMolhado(r.calibracao.molhado)
    return r
  }, r => `Ponto ${ponto} gravado: ${r.amostra.media} (média de ${r.amostra.amostras} leituras, entre ${r.amostra.min} e ${r.amostra.max}).`)

  const salvar = () => a.run(async () => {
    const r = await api(url, { method: 'PUT', body: { seco: Number(seco), molhado: Number(molhado), recalcular: recalc } })
    await reload(); return r
  }, r => `Calibração salva${r.recalculadas ? ` e ${r.recalculadas} leituras antigas recalculadas` : ''}.`)

  const recalcular = () => a.run(() => api(`${url}/recalcular`, { method: 'POST' }), r => `${r.recalculadas} leituras recalculadas.`)
  const padrao = () => a.run(async () => { await api(url, { method: 'DELETE' }); await reload(); setSeco(''); setMolhado('') }, 'Voltou a usar a calibração padrão do servidor.')

  return (
    <div className="card">
      <h2 className="mb">Calibração do sensor de solo</h2>
      <p className="sub mb">O ESP32 envia um valor bruto. A calibração diz qual valor é “0% de umidade” (sensor no ar) e qual é “100%” (sensor na água) — o painel converte o resto.</p>
      <dl className="kv mb">
        <dt>Em uso</dt><dd>{completa ? `seco ${c.seco} · molhado ${c.molhado}` : 'padrão do servidor'}</dd>
        {c.calibradoEm && <><dt>Calibrado em</dt><dd>{fmtDateTime(c.calibradoEm)}</dd></>}
        <dt>Valor bruto agora</dt><dd>{bruto != null ? bruto : 'sem leitura bruta recente'}</dd>
        <dt>Umidade agora</dt><dd>{leitura?.umidadeSolo != null ? `${fmt(leitura.umidadeSolo)}%` : '—'}</dd>
      </dl>

      <h3 className="mb">Passo a passo</h3>
      <ol className="steps-list">
        <li>Deixe o sensor <b>no ar</b>, limpo e seco, e espere cerca de 1 minuto. <button className="btn sm" disabled={a.busy} onClick={()=>capturar('seco')}>Capturar ponto seco</button></li>
        <li>Mergulhe a ponta do sensor <b>na água</b> (até a marca) e espere cerca de 1 minuto. <button className="btn sm" disabled={a.busy} onClick={()=>capturar('molhado')}>Capturar ponto molhado</button></li>
      </ol>
      <p className="sub mb">Cada captura usa a média das últimas leituras (até 10 min). O sensor envia a cada {d.intervaloSegundos} s, então espere chegarem 2 ou mais.</p>

      <h3 className="mb">Ou informe os valores</h3>
      <div className="grid g2">
        <div className="field"><label htmlFor="cs">Valor seco (no ar)</label><input id="cs" className="input" type="number" value={seco} onChange={e=>setSeco(e.target.value)}/></div>
        <div className="field"><label htmlFor="cm">Valor molhado (na água)</label><input id="cm" className="input" type="number" value={molhado} onChange={e=>setMolhado(e.target.value)}/></div>
      </div>
      {pct != null && <p className="sub mb">Com esses valores, a leitura bruta atual ({bruto}) equivale a <b>{fmt(pct)}%</b>.</p>}
      <label className="row mb" style={{fontSize:13.5}}><input type="checkbox" checked={recalc} onChange={e=>setRecalc(e.target.checked)}/>Recalcular as leituras antigas com essa calibração</label>
      <div className="row wrap">
        <button className="btn primary" disabled={a.busy || seco === '' || molhado === ''} onClick={salvar}>Salvar calibração</button>
        {completa && <button className="btn" disabled={a.busy} onClick={recalcular}>Recalcular histórico</button>}
        {d.calibracao && <button className="btn" disabled={a.busy} onClick={padrao}>Voltar ao padrão</button>}
      </div>
      <Msg msg={a.msg}/>
    </div>
  )
}

function Compartilhamento({ d, reload }) {
  const nav = useNavigate()
  const [email, setEmail] = useState('')
  const a = useAcao()
  const proprietario = d.papel === 'proprietario'
  const add = async e => { e.preventDefault(); const r = await a.run(() => api(`/dispositivos/${d._id}/membros`, { method: 'POST', body: { email } }), 'Sensor compartilhado.'); if (r) { setEmail(''); reload() } }
  const remover = id => a.run(async () => { await api(`/dispositivos/${d._id}/membros/${id}`, { method: 'DELETE' }); await reload() }, 'Acesso removido.')
  const sair = async () => { if (!window.confirm('Sair deste sensor? Você deixa de ver as leituras dele.')) return; const r = await a.run(() => api(`/dispositivos/${d._id}/membros/eu`, { method: 'DELETE' })); if (r) { await reload(); nav('/sensores') } }
  return (
    <div className="card">
      <h2 className="mb">Quem usa este sensor</h2>
      <dl className="kv mb"><dt>Proprietário</dt><dd>{proprietario ? 'você' : d.proprietario?.email}</dd></dl>
      {proprietario ? <>
        {d.membros.length === 0 && <p className="muted mb">Só você usa este sensor.</p>}
        {d.membros.map(m => (
          <div className="list-item between" key={m._id} style={{ alignItems: 'center' }}>
            <span>{m.email}</span><button className="btn sm" disabled={a.busy} onClick={()=>remover(m._id)}>Remover</button>
          </div>))}
        <form onSubmit={add} className="mt">
          <div className="field"><label htmlFor="em">Compartilhar com (e-mail de quem já tem conta)</label>
            <input id="em" className="input" type="email" required placeholder="pessoa@exemplo.com" value={email} onChange={e=>setEmail(e.target.value)}/></div>
          <button className="btn primary" disabled={a.busy}>Compartilhar</button>
        </form>
        <p className="sub mt">Quem recebe acesso vê as leituras, calibra e liga as próprias safras a este sensor. Só você gerencia quem tem acesso.</p>
      </> : <>
        <p className="muted mb">Este sensor foi compartilhado com você. Você vê as leituras, calibra e liga suas safras a ele.</p>
        <button className="btn" disabled={a.busy} onClick={sair}>Sair deste sensor</button>
      </>}
      <Msg msg={a.msg}/>
    </div>
  )
}

function SafrasDoSensor({ d, safras, reload }) {
  const [add, setAdd] = useState('')
  const a = useAcao()
  const ligadas = safras.filter(s => s.canalId === d.canalId)
  const livres = safras.filter(s => s.canalId !== d.canalId && s.status === 'ativa')
  const ligar = (id, canalId) => a.run(async () => { await api(`/safras/${id}`, { method: 'PATCH', body: { canalId } }); await reload() }, canalId ? 'Safra ligada ao sensor.' : 'Safra desligada (volta a usar todos os seus sensores).')
  return (
    <div className="card">
      <h2 className="mb">Safras monitoradas por este sensor</h2>
      <p className="sub mb">Um mesmo sensor pode monitorar várias safras.</p>
      {ligadas.length === 0 && <p className="muted mb">Nenhuma safra sua está ligada especificamente a este sensor.</p>}
      {ligadas.map(s => (
        <div className="list-item between" key={s._id} style={{ alignItems: 'center' }}>
          <Link to={`/safras/${s._id}`}><b>{s.nome}</b> <span className="muted">· {s.variedade}</span></Link>
          <button className="btn sm" disabled={a.busy} onClick={()=>ligar(s._id, '')}>Desligar</button>
        </div>))}
      {livres.length > 0 && <div className="row mt wrap">
        <select className="input" style={{ width: 240 }} aria-label="Safra para ligar" value={add} onChange={e=>setAdd(e.target.value)}>
          <option value="">Ligar outra safra…</option>{livres.map(s => <option key={s._id} value={s._id}>{s.nome}</option>)}
        </select>
        <button className="btn primary" disabled={!add || a.busy} onClick={async()=>{ await ligar(add, d.canalId); setAdd('') }}>Ligar</button>
      </div>}
      <Msg msg={a.msg}/>
    </div>
  )
}

export default function SensorDetail(){
  const { id }=useParams()
  const { dispositivos, safras, ultimas, loading, reload } = useData()
  const d=dispositivos.find(x=>x._id===id)
  const [edit,setEdit]=useState(null)
  const edicao=useAcao()
  const rows=useAsync(async()=>{
    if(!d) return []
    const inicio=new Date(Date.now()-30*24*3600e3).toISOString()
    return (await api('/leituras',{query:{canalId:d.canalId,inicio,limite:50}})).reverse()
  },[d?.canalId])

  if(loading) return <div className="card"><div className="skeleton" style={{height:120}}/></div>
  if(!d) return <div className="empty">Sensor não encontrado. <Link to="/sensores">Voltar</Link></div>
  const l=ultimas[d.canalId]

  const salvar=async e=>{
    e.preventDefault()
    const r=await edicao.run(()=>api(`/dispositivos/${d._id}`,{method:'PATCH',body:{nome:edit.nome.trim(),intervaloSegundos:Number(edit.intervaloSegundos)}}))
    if(r){ setEdit(null); await reload() }
  }

  return (
    <>
      <Header title={d.nome} sub={`Canal ThingSpeak ${d.canalId}${d.papel==='membro'?` · compartilhado por ${d.proprietario?.email}`:''}`}><Chip s={deviceStatus(d,l)}/><Link to="/sensores" className="btn">Todos os sensores</Link></Header>
      <div className="grid g2 stack">
        <div className="card"><div className="row between mb"><h2>Dispositivo</h2>{!edit&&<button className="btn sm" onClick={()=>setEdit({nome:d.nome,intervaloSegundos:d.intervaloSegundos})}>Editar</button>}</div>
          {edit?<form onSubmit={salvar}>
            <div className="field"><label htmlFor="n">Nome</label><input id="n" className="input" required value={edit.nome} onChange={e=>setEdit({...edit,nome:e.target.value})}/></div>
            <div className="field"><label htmlFor="i">Intervalo de envio (segundos)</label><input id="i" className="input" type="number" min="15" required value={edit.intervaloSegundos} onChange={e=>setEdit({...edit,intervaloSegundos:e.target.value})}/></div>
            <div className="row"><button type="button" className="btn" onClick={()=>setEdit(null)}>Cancelar</button><button className="btn primary" disabled={edicao.busy}>Salvar</button></div>
          </form>:
          <dl className="kv">
            <dt>Nome</dt><dd>{d.nome}</dd><dt>Canal</dt><dd>{d.canalId}</dd>
            <dt>Intervalo</dt><dd>a cada {d.intervaloSegundos} s</dd>
            <dt>Cadastrado em</dt><dd>{fmtDateTime(d.createdAt)}</dd>
            <dt>Última leitura</dt><dd>{l?`${timeAgo(l.lidoEm)} (${fmtDateTime(l.lidoEm)})`:'nenhuma recebida'}</dd></dl>}
          <Msg msg={edicao.msg}/>
          <p className="sub mt">Considera-se offline quando não chega leitura em 3× o intervalo (mínimo de 2 min).</p>
        </div>
        <div className="card"><h2 className="mb">Valores atuais</h2>
          {l?<dl className="kv"><dt>Umidade do solo</dt><dd>{fmt(l.umidadeSolo)}%</dd><dt>Temperatura</dt><dd>{fmt(l.temperatura)} °C</dd><dt>Umidade do ar</dt><dd>{fmt(l.umidadeAr)}%</dd></dl>
            :<div className="empty">Este canal ainda não enviou leituras. Confira se o ESP32 está publicando no ThingSpeak e se o servidor está assinando o canal.</div>}
        </div>
      </div>

      <div className="grid g2 stack mt">
        <Calibracao key={d._id} d={d} leitura={l} reload={reload}/>
        <div style={{display:'grid',gap:16,alignContent:'start'}}>
          <Compartilhamento d={d} reload={reload}/>
          <SafrasDoSensor d={d} safras={safras} reload={reload}/>
        </div>
      </div>

      <div className="card mt table-wrap"><h2 className="mb">Últimas 50 leituras</h2>
        {rows.loading?<div className="skeleton" style={{height:80}}/>:rows.data?.length?
        <table><thead><tr><th>Data e hora</th><th>Umidade solo</th><th>Valor bruto</th><th>Temperatura</th><th>Umidade ar</th></tr></thead>
          <tbody>{rows.data.map(r=><tr key={r._id}><td>{fmtDateTime(r.lidoEm)}</td><td>{fmt(r.umidadeSolo)}{r.umidadeSolo!=null&&'%'}</td><td>{r.umidadeSoloBruta??'—'}</td><td>{fmt(r.temperatura)} °C</td><td>{fmt(r.umidadeAr)}%</td></tr>)}</tbody></table>
        :<div className="empty">Nenhuma leitura nos últimos 30 dias.</div>}</div>
    </>
  )
}
