import React, { useState } from 'react'
import { Download, FileText } from 'lucide-react'
import { Header, ErrorBanner } from '../components/ui.jsx'
import { HistoryChart } from '../components/Charts.jsx'
import { useData } from '../data.jsx'
import { useSerieIntervalo } from '../lib/hooks.js'
import { fmt, diaDeRecife } from '../lib/derive.js'

const MS_DIA = 24 * 3600e3
// Sugestões de período: só preenchem as datas, que continuam editáveis
const diasAtras = n => diaDeRecife(new Date(Date.now() - n * MS_DIA))
const SUGESTOES = [
  { id: 'hoje', label: 'Hoje', de: () => diaDeRecife() },
  { id: '7d', label: 'Últimos 7 dias', de: () => diasAtras(6) },
  { id: '30d', label: 'Últimos 30 dias', de: () => diasAtras(29) },
  { id: '90d', label: 'Últimos 90 dias', de: () => diasAtras(89) },
]

export default function Reports(){
  const { safras, error, reload } = useData()
  const [plot,setPlot]=useState('')   // '' = todos os meus sensores
  const [de,setDe]=useState(()=>diasAtras(29))
  const [ate,setAte]=useState(()=>diaDeRecife())
  const [vars,setVars]=useState({moisture:true,temp:true,air:true})
  const s=safras.find(x=>x._id===plot)

  const dias = de && ate ? Math.round((new Date(ate) - new Date(de)) / MS_DIA) + 1 : 0
  const erroPeriodo = !de || !ate ? 'Informe as duas datas.' : de > ate ? 'A data inicial é depois da final.' : dias > 366 ? 'O período máximo é de 366 dias.' : ''
  const { rows, loading, error: erroSerie } = useSerieIntervalo(s?.canalId||'', erroPeriodo ? '' : de, erroPeriodo ? '' : ate)

  const sugestaoAtiva = SUGESTOES.find(x => x.de() === de && ate === diaDeRecife())?.id
  const csv=()=>{
    const linhas=['data_hora;umidade_solo_pct;temperatura_c;umidade_ar_pct',...rows.map(d=>[new Date(d.ts).toISOString(),d.moisture??'',d.temp??'',d.air??''].join(';'))].join('\n')
    const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([linhas],{type:'text/csv'}));a.download=`vinhasense_${(s?.nome||'todos').replace(/\W+/g,'_')}_${de}_a_${ate}.csv`;a.click()
  }
  return (
    <>
      <Header title="Relatórios" sub={`${dias>0&&!erroPeriodo?`${dias} dia(s) · `:''}${dias>7?'médias por dia':'médias por hora'}, direto do banco de leituras`}>
        <button className="btn" onClick={csv} disabled={!rows.length}><Download size={17}/>CSV</button>
        <button className="btn primary" onClick={()=>window.print()}><FileText size={17}/>PDF</button>
      </Header>
      <ErrorBanner error={error} onRetry={reload}/>
      <div className="card mb">
        <div className="row wrap" style={{gap:18,alignItems:'flex-end'}}>
          <div className="field" style={{margin:0}}><label htmlFor="rs">Safra</label>
            <select id="rs" className="input" style={{width:240}} value={plot} onChange={e=>setPlot(e.target.value)}>
              <option value="">Todos os meus sensores</option>
              {safras.map(p=><option key={p._id} value={p._id}>{p.nome} — {p.variedade}</option>)}</select></div>
          <div className="field" style={{margin:0}}><label htmlFor="de">De</label><input id="de" className="input" type="date" max={ate||undefined} value={de} onChange={e=>setDe(e.target.value)}/></div>
          <div className="field" style={{margin:0}}><label htmlFor="ate">Até</label><input id="ate" className="input" type="date" min={de||undefined} value={ate} onChange={e=>setAte(e.target.value)}/></div>
        </div>
        <div className="row wrap mt" style={{gap:8}}>
          <span className="muted" style={{fontSize:13}}>Sugestões:</span>
          {SUGESTOES.map(x=><button key={x.id} className={`btn sm ${sugestaoAtiva===x.id?'primary':''}`} onClick={()=>{setDe(x.de());setAte(diaDeRecife())}}>{x.label}</button>)}
        </div>
        <div className="row wrap mt" style={{gap:18}}>
          <label className="row"><input type="checkbox" checked={vars.moisture} onChange={e=>setVars({...vars,moisture:e.target.checked})}/>Umidade do solo</label>
          <label className="row"><input type="checkbox" checked={vars.temp} onChange={e=>setVars({...vars,temp:e.target.checked})}/>Temperatura</label>
          <label className="row"><input type="checkbox" checked={vars.air} onChange={e=>setVars({...vars,air:e.target.checked})}/>Umidade do ar</label>
        </div>
        {erroPeriodo&&<p className="form-err mt" role="alert">{erroPeriodo}</p>}
      </div>
      <ErrorBanner error={erroSerie}/>
      <div className="card">{loading?<div className="skeleton" style={{height:300}}/>:<HistoryChart data={rows} show={vars} height={320}/>}</div>
      <div className="card mt table-wrap"><h2 className="mb">Prévia dos dados</h2>
        {rows.length===0?<div className="empty">Sem leituras neste período.</div>:
        <table><thead><tr><th>Período</th>{vars.moisture&&<th>Umidade solo (%)</th>}{vars.temp&&<th>Temp. (°C)</th>}{vars.air&&<th>Umidade ar (%)</th>}</tr></thead>
          <tbody>{rows.slice(-8).reverse().map((d,i)=><tr key={i}><td>{d.t}</td>{vars.moisture&&<td>{fmt(d.moisture)}</td>}{vars.temp&&<td>{fmt(d.temp)}</td>}{vars.air&&<td>{fmt(d.air)}</td>}</tr>)}</tbody></table>}
        {rows.length>8&&<div className="muted" style={{fontSize:12.5,marginTop:8}}>Mostrando os 8 períodos mais recentes de {rows.length}. O CSV traz todos.</div>}
      </div>
    </>
  )
}
