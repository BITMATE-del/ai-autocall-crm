import {NextRequest,NextResponse} from "next/server";
import {currentUser,database} from "@/lib/auth";
import {ensureStockFillTimeCorrectionSchema} from "@/lib/stock-fill-time-correction";
export const dynamic="force-dynamic";
export async function GET(req:NextRequest){
 const u=await currentUser();if(!u?.id)return NextResponse.json({error:"LOGIN_REQUIRED"},{status:401});
 const id=req.nextUrl.searchParams.get("id");
 try{
  if(id&&!/^[a-f\d-]{36}$/i.test(id))return NextResponse.json({error:"INVALID_ID"},{status:400});
  await ensureStockFillTimeCorrectionSchema();
  const params=id?[u.id,id]:[u.id];
  const result=await database().query(`SELECT o.id,o.symbol,o.side,o.qty,o.realized_cost_krw,o.realized_pnl_krw,
   COALESCE(t.corrected_at,o.created_at) AS displayed_at
   FROM km_stock_internal_orders o
   LEFT JOIN LATERAL(
    SELECT corrected_at FROM km_stock_fill_time_corrections
    WHERE order_id=o.id ORDER BY created_at DESC,id DESC LIMIT 1
   ) t ON TRUE
   WHERE o.user_id=$1 AND o.side='SELL' AND o.status='INTERNAL_FILLED'
   AND o.realized_cost_krw IS NOT NULL AND o.realized_pnl_krw IS NOT NULL
   ${id?"AND o.id=$2::uuid":""} ORDER BY o.created_at DESC LIMIT 100`,params);
  const names:Record<string,string>={"005930":"삼성전자","000660":"SK하이닉스","035420":"NAVER","035720":"카카오","005380":"현대차","068270":"셀트리온"};
  const rows=result.rows.map(t=>{const profit=Number(t.realized_pnl_krw),cost=Number(t.realized_cost_krw);
   return {id:t.id,symbol:t.symbol,stockName:names[t.symbol]||null,side:"SELL",result:profit>0?"WIN":profit<0?"LOSS":"DRAW",profitKrw:profit,roiPercent:cost>0?Math.round(profit/cost*10000)/100:null,settledAt:t.displayed_at,qty:Number(t.qty)};});
  if(id&&!rows.length)return NextResponse.json({error:"NO_VERIFIED_RESULT"},{status:404});
  return NextResponse.json(id?rows[0]:{results:rows},{headers:{"Cache-Control":"private, no-store"}});
 }catch(e){
  const detail=e instanceof Error?e.message:String(e);
  console.error("STOCK_RESULTS_QUERY_FAILED",{category:detail.includes("relation")?"SCHEMA":detail.includes("timeout")?"TIMEOUT":"DATABASE",message:detail.slice(0,180)});
  return NextResponse.json({error:"STOCK_RESULT_UNAVAILABLE"},{status:503,headers:{"Cache-Control":"no-store"}});
 }
}
