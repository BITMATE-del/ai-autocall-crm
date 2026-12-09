import {NextResponse} from "next/server";
import {database,init} from "@/lib/auth";
import {ensureMemberActivity} from "@/lib/member-activity";
import {ensureStockTradeSchema} from "@/lib/stock-trade-engine";
import {getKrStockQuote} from "@/lib/kr-stock-quote";
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const numeric=(v:unknown)=>Number(v||0);
export type MemberLogViewer={id:string;role:"ADMIN"|"SUB_HQ"|"AGENT";org:string|null};
export async function getMemberLogs(req:Request,viewer:MemberLogViewer){
 const url=new URL(req.url);
 const q=(url.searchParams.get("q")||"").trim().slice(0,70);
 const id=url.searchParams.get("memberId")||"";
 const periodRaw=Number(url.searchParams.get("days")||30);
 const days=[0,7,30,90].includes(periodRaw)?periodRaw:30;
 if(id&&!uuid.test(id))return NextResponse.json({error:"INVALID_MEMBER"},{status:400});
 const db=database();
 try{
  await init();
  await ensureMemberActivity();
  if(!id){
   const r=await db.query(`SELECT u.id,u.username,p.legal_name,u.created_at,s.last_login_at,s.last_seen_at,s.last_page,
    COALESCE(w.balance,0)::bigint AS balance
    FROM km_users u
    LEFT JOIN km_member_profiles p ON p.user_id=u.id
    LEFT JOIN km_member_activity_state s ON s.user_id=u.id
    LEFT JOIN km_krw_wallets w ON w.user_id=u.id
    WHERE NOT EXISTS(SELECT 1 FROM km_admin_roles a WHERE a.user_id=u.id)
    AND NOT EXISTS(SELECT 1 FROM km_organization_members om WHERE om.user_id=u.id AND om.status='ACTIVE')
    AND ($2='ADMIN' OR EXISTS(SELECT 1 FROM km_member_attributions ma
      JOIN km_referral_codes rc ON rc.id=ma.referral_code_id
      WHERE ma.user_id=u.id AND (
        ($2='AGENT' AND ma.agent_id=$3 AND rc.agent_id=$3 AND rc.organization_id=$4)
        OR ($2='SUB_HQ' AND ma.sub_hq_id=$4 AND ma.organization_id=$4 AND rc.organization_id=$4)
      )))
    AND ($1='' OR u.username ILIKE '%'||$1||'%' OR COALESCE(p.legal_name,'') ILIKE '%'||$1||'%' OR u.id::text=$1)
    ORDER BY COALESCE(s.last_seen_at,s.last_login_at,u.created_at) DESC LIMIT 100`,[q,viewer.role,viewer.id,viewer.org]);
   return NextResponse.json({members:r.rows.map(x=>({...x,balance:numeric(x.balance)})),trackingSince:"신규 기능 적용 이후부터 수집",days},{headers:{"Cache-Control":"no-store, private"}});
  }
  const person=await db.query(`SELECT u.id,u.username,p.legal_name,u.created_at,s.last_login_at,s.last_seen_at,s.last_page,COALESCE(w.balance,0)::bigint AS balance
   FROM km_users u LEFT JOIN km_member_profiles p ON p.user_id=u.id
   LEFT JOIN km_member_activity_state s ON s.user_id=u.id
   LEFT JOIN km_krw_wallets w ON w.user_id=u.id
   WHERE u.id=$1 AND NOT EXISTS(SELECT 1 FROM km_admin_roles a WHERE a.user_id=u.id)
   AND NOT EXISTS(SELECT 1 FROM km_organization_members om WHERE om.user_id=u.id AND om.status='ACTIVE')
   AND ($2='ADMIN' OR EXISTS(SELECT 1 FROM km_member_attributions ma
      JOIN km_referral_codes rc ON rc.id=ma.referral_code_id
      WHERE ma.user_id=u.id AND (
        ($2='AGENT' AND ma.agent_id=$3 AND rc.agent_id=$3 AND rc.organization_id=$4)
        OR ($2='SUB_HQ' AND ma.sub_hq_id=$4 AND ma.organization_id=$4 AND rc.organization_id=$4)
      )))`,[id,viewer.role,viewer.id,viewer.org]);
  if(!person.rowCount)return NextResponse.json({error:"MEMBER_NOT_FOUND_OR_OUT_OF_SCOPE"},{status:404});
  const timeClause="($2::int=0 OR created_at>=NOW()-($2::int * INTERVAL '1 day'))";
  await ensureStockTradeSchema();
  const [stock,cfd,ledger,activity,audit,stockStats,cfdStats,holdings]=await Promise.all([
   db.query(`SELECT id,symbol,side,qty,price_krw,gross_krw,realized_pnl_krw,created_at FROM km_stock_internal_orders WHERE user_id=$1 AND ${timeClause} ORDER BY created_at DESC LIMIT 150`,[id,days]),
   db.query(`SELECT id,symbol,direction,duration_minutes,amount_krw,entry_price,exit_price,result,payout_krw,status,created_at,settled_at,expires_at FROM km_cfd_orders WHERE user_id=$1 AND ${timeClause} ORDER BY created_at DESC LIMIT 150`,[id,days]),
   db.query(`SELECT id,kind,delta_krw,created_at FROM km_krw_ledger WHERE user_id=$1 AND ${timeClause} ORDER BY created_at DESC LIMIT 150`,[id,days]),
   db.query(`SELECT id,event,context,created_at FROM km_member_activity_events WHERE user_id=$1 AND ${timeClause} ORDER BY created_at DESC LIMIT 150`,[id,days]),
   db.query(`SELECT id,action,created_at FROM km_admin_member_audit WHERE member_id=$1 AND ${timeClause} ORDER BY created_at DESC LIMIT 100`,[id,days]).catch(e=>{if((e as {code?:string}).code==="42P01")return {rows:[]};throw e}),
   db.query(`SELECT COUNT(*)::int AS total,
    COUNT(*) FILTER(WHERE side='BUY')::int AS buys,COUNT(*) FILTER(WHERE side='SELL')::int AS sells,
    COALESCE(SUM(realized_pnl_krw) FILTER(WHERE side='SELL' AND realized_pnl_krw>0),0)::bigint AS profit,
    COALESCE(SUM(-realized_pnl_krw) FILTER(WHERE side='SELL' AND realized_pnl_krw<0),0)::bigint AS loss,
    COUNT(*) FILTER(WHERE side='SELL' AND realized_pnl_krw IS NULL)::int AS unverified
    FROM km_stock_internal_orders WHERE user_id=$1 AND ${timeClause}`,[id,days]),
   db.query(`SELECT COUNT(*)::int AS total,COUNT(*) FILTER(WHERE status='ACTIVE')::int AS active,
    COUNT(*) FILTER(WHERE status='SETTLED')::int AS settled,
    COALESCE(SUM(GREATEST(COALESCE(payout_krw,0)-amount_krw,0)) FILTER(WHERE status='SETTLED' AND result<>'VOID'),0)::bigint AS profit,
    COALESCE(SUM(GREATEST(amount_krw-COALESCE(payout_krw,0),0)) FILTER(WHERE status='SETTLED' AND result<>'VOID'),0)::bigint AS loss
    FROM km_cfd_orders WHERE user_id=$1 AND ${timeClause}`,[id,days]),
   db.query("SELECT symbol,qty,cost_krw FROM km_stock_positions WHERE user_id=$1 AND qty>0 AND symbol ~ '^[0-9]{6}$' ORDER BY symbol LIMIT 60",[id])
  ]);
  // Open stock positions are never realized P&L. Evaluate against fresh reference
  // quotes separately; do not substitute average cost or last execution on outage.
  const held=holdings.rows as {symbol:string;qty:string;cost_krw:string}[];
  const concurrency=4;let cursor=0;
  const valuations:Array<{symbol:string;qty:number;costKrw:number;averageCostKrw:number;priceKrw:number|null;marketValueKrw:number|null;unrealizedPnlKrw:number|null;returnPct:number|null;asOf:string|null;marketStatus:string|null;quoteError:string|null}>=new Array(held.length);
  await Promise.all(Array.from({length:Math.min(concurrency,held.length)},async()=>{
   while(cursor<held.length){
    const i=cursor++,h=held[i],qty=numeric(h.qty),costKrw=numeric(h.cost_krw);
    const averageCostKrw=qty>0?costKrw/qty:0;
    let priceKrw:number|null=null,marketValueKrw:number|null=null,unrealizedPnlKrw:number|null=null,returnPct:number|null=null,asOf:string|null=null,marketStatus:string|null=null,quoteError:string|null=null;
    try{
     const quote=await getKrStockQuote(h.symbol,false);
     if(!Number.isSafeInteger(qty)||qty<1||!Number.isSafeInteger(costKrw)||costKrw<0)throw Error("INVALID_HOLDING");
     priceKrw=quote.price;marketValueKrw=qty*quote.price;
     if(!Number.isSafeInteger(marketValueKrw))throw Error("INVALID_VALUATION");
     unrealizedPnlKrw=marketValueKrw-costKrw;
     returnPct=costKrw>0?Math.round(unrealizedPnlKrw/costKrw*10000)/100:null;
     asOf=quote.asOf;marketStatus=quote.marketStatus;
    }catch(e){quoteError=e instanceof Error?e.message:"시세 조회 실패";}
    valuations[i]={symbol:h.symbol,qty,costKrw,averageCostKrw,priceKrw,marketValueKrw,unrealizedPnlKrw,returnPct,asOf,marketStatus,quoteError};
   }
  }));
  const priced=valuations.filter(x=>x.marketValueKrw!==null);
  const valuationSummary={
   totalHoldings:held.length,pricedHoldings:priced.length,
   marketValueKrw:priced.reduce((v,x)=>v+(x.marketValueKrw||0),0),
   costKrw:priced.reduce((v,x)=>v+x.costKrw,0),
   unrealizedPnlKrw:priced.reduce((v,x)=>v+(x.unrealizedPnlKrw||0),0),
   asOf:new Date().toISOString(),
   complete:priced.length===held.length&&held.length<60,
   truncated:held.length===60
  };
  const s=stockStats.rows[0],c=cfdStats.rows[0];
  const transactions=[
   ...stock.rows.map(x=>({id:x.id,kind:"STOCK",event:x.side==="BUY"?"주식 매수":"주식 매도",symbol:x.symbol,detail:x.qty+"주 · "+Number(x.price_krw).toLocaleString("ko-KR")+"원",amount:numeric(x.gross_krw),pnl:x.side==="SELL"&&x.realized_pnl_krw!=null?numeric(x.realized_pnl_krw):null,at:x.created_at})),
   ...cfd.rows.map(x=>({id:x.id,kind:"CFD",event:"CFD "+(x.direction==="UP"?"상승":"하락"),symbol:x.symbol,detail:x.status==="ACTIVE"?"진행 중":String(x.result||"정산 확인 필요"),amount:numeric(x.amount_krw),pnl:x.status==="SETTLED"&&x.result!=="VOID"?numeric(x.payout_krw)-numeric(x.amount_krw):null,at:x.created_at,settledAt:x.settled_at})),
   ...ledger.rows.filter(x=>!/^(STOCK_INTERNAL_|CFD_STAKE|CFD_PAYOUT)/.test(String(x.kind))).map(x=>({id:x.id,kind:"WALLET",event:x.kind,symbol:null,detail:"원화 잔액 변동",amount:numeric(x.delta_krw),pnl:null,at:x.created_at})),
   ...activity.rows.map(x=>({id:x.id,kind:"ACTIVITY",event:x.event==="LOGIN"?"로그인":"화면 활동",symbol:null,detail:x.context||"",amount:null,pnl:null,at:x.created_at})),
   ...audit.rows.map(x=>({id:x.id,kind:"ADMIN",event:"관리자 "+x.action,symbol:null,detail:"관리자 변경 기록",amount:null,pnl:null,at:x.created_at}))
  ].sort((a,b)=>new Date(b.at).getTime()-new Date(a.at).getTime()).slice(0,300);
  const stockProfit=numeric(s.profit),stockLoss=numeric(s.loss),cfdProfit=numeric(c.profit),cfdLoss=numeric(c.loss);
  return NextResponse.json({
   member:{...person.rows[0],balance:numeric(person.rows[0].balance)},
   days,summary:{stockOrders:numeric(s.total),stockBuys:numeric(s.buys),stockSells:numeric(s.sells),cfdOrders:numeric(c.total),cfdActive:numeric(c.active),cfdSettled:numeric(c.settled),stockProfit,stockLoss,cfdProfit,cfdLoss,totalProfit:stockProfit+cfdProfit,totalLoss:stockLoss+cfdLoss,netPnl:stockProfit+cfdProfit-stockLoss-cfdLoss,unverifiedStockSells:numeric(s.unverified)},
   holdings:valuations,valuationSummary,
   events:transactions,limits:{events:300,perCategory:150},
   note:"실현손익만 합산하며 입출금은 손익에서 제외합니다. 과거 로그인 기록은 소급 생성하지 않습니다."
  },{headers:{"Cache-Control":"no-store, private"}});
 }catch(e){console.error("ADMIN_MEMBER_LOGS_FAILED",e instanceof Error?e.message:"ERROR");return NextResponse.json({error:"MEMBER_LOGS_UNAVAILABLE"},{status:503})}
}
 ORDER BY symbol LIMIT 60",[id])
  ]);
  const s=stockStats.rows[0],c=cfdStats.rows[0];
  const transactions=[
   ...stock.rows.map(x=>({id:x.id,kind:"STOCK",event:x.side==="BUY"?"주식 매수":"주식 매도",symbol:x.symbol,detail:x.qty+"주 · "+Number(x.price_krw).toLocaleString("ko-KR")+"원",amount:numeric(x.gross_krw),pnl:x.side==="SELL"&&x.realized_pnl_krw!=null?numeric(x.realized_pnl_krw):null,at:x.created_at})),
   ...cfd.rows.map(x=>({id:x.id,kind:"CFD",event:"CFD "+(x.direction==="UP"?"상승":"하락"),symbol:x.symbol,detail:x.status==="ACTIVE"?"진행 중":String(x.result||"정산 확인 필요"),amount:numeric(x.amount_krw),pnl:x.status==="SETTLED"&&x.result!=="VOID"?numeric(x.payout_krw)-numeric(x.amount_krw):null,at:x.created_at,settledAt:x.settled_at})),
   ...ledger.rows.filter(x=>!/^(STOCK_INTERNAL_|CFD_STAKE|CFD_PAYOUT)/.test(String(x.kind))).map(x=>({id:x.id,kind:"WALLET",event:x.kind,symbol:null,detail:"원화 잔액 변동",amount:numeric(x.delta_krw),pnl:null,at:x.created_at})),
   ...activity.rows.map(x=>({id:x.id,kind:"ACTIVITY",event:x.event==="LOGIN"?"로그인":"화면 활동",symbol:null,detail:x.context||"",amount:null,pnl:null,at:x.created_at})),
   ...audit.rows.map(x=>({id:x.id,kind:"ADMIN",event:"관리자 "+x.action,symbol:null,detail:"관리자 변경 기록",amount:null,pnl:null,at:x.created_at}))
  ].sort((a,b)=>new Date(b.at).getTime()-new Date(a.at).getTime()).slice(0,300);
  const stockProfit=numeric(s.profit),stockLoss=numeric(s.loss),cfdProfit=numeric(c.profit),cfdLoss=numeric(c.loss);
  return NextResponse.json({
   member:{...person.rows[0],balance:numeric(person.rows[0].balance)},
   days,summary:{stockOrders:numeric(s.total),stockBuys:numeric(s.buys),stockSells:numeric(s.sells),cfdOrders:numeric(c.total),cfdActive:numeric(c.active),cfdSettled:numeric(c.settled),stockProfit,stockLoss,cfdProfit,cfdLoss,totalProfit:stockProfit+cfdProfit,totalLoss:stockLoss+cfdLoss,netPnl:stockProfit+cfdProfit-stockLoss-cfdLoss,unverifiedStockSells:numeric(s.unverified)},
   events:transactions,limits:{events:300,perCategory:150},
   note:"실현손익만 합산하며 입출금은 손익에서 제외합니다. 과거 로그인 기록은 소급 생성하지 않습니다."
  },{headers:{"Cache-Control":"no-store, private"}});
 }catch(e){console.error("ADMIN_MEMBER_LOGS_FAILED",e instanceof Error?e.message:"ERROR");return NextResponse.json({error:"MEMBER_LOGS_UNAVAILABLE"},{status:503})}
}
