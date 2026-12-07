import {ensureStockEventSchema} from "@/lib/stock-event";
import {ensureStockFillTimeCorrectionSchema} from "@/lib/stock-fill-time-correction";
import {NextResponse} from "next/server";
import {currentUser,database} from "@/lib/auth";
import {ensureStockTradeSchema,executeStockOrder} from "@/lib/stock-trade-engine";
export const dynamic="force-dynamic";
export async function GET(){const u=await currentUser();if(!u?.id)return NextResponse.json({error:"LOGIN_REQUIRED"},{status:401});try{await ensureStockTradeSchema();await ensureStockEventSchema();await ensureStockFillTimeCorrectionSchema();const [w,p,o]=await Promise.all([database().query("SELECT balance FROM km_krw_wallets WHERE user_id=$1",[u.id]),database().query(`SELECT p.symbol,p.qty,p.cost_krw,
 COALESCE(g.locked_qty,0)::bigint AS locked_qty,
 GREATEST(0,p.qty-COALESCE(g.locked_qty,0))::bigint AS sellable_qty,
 g.unlock_at
 FROM km_stock_positions p LEFT JOIN LATERAL
 (SELECT COALESCE(SUM(available_qty),0)::bigint AS locked_qty,
 MIN(granted_at + lockup_days * INTERVAL '1 day') AS unlock_at
 FROM km_stock_event_grants
 WHERE user_id=p.user_id AND symbol=p.symbol AND available_qty>0
 AND granted_at + lockup_days * INTERVAL '1 day' > NOW()) g ON TRUE
 WHERE p.user_id=$1 AND p.qty>0 ORDER BY p.symbol`,[u.id]),database().query(`SELECT o.id,o.symbol,o.side,o.qty,o.price_krw,o.gross_krw,o.fee_krw,o.status,o.quote_source,COALESCE(t.corrected_at,o.created_at) AS created_at,o.created_at AS original_created_at,t.corrected_at AS corrected_at,t.reason AS correction_reason FROM km_stock_internal_orders o LEFT JOIN LATERAL(SELECT corrected_at,reason FROM km_stock_fill_time_corrections WHERE order_id=o.id ORDER BY created_at DESC,id DESC LIMIT 1)t ON TRUE WHERE o.user_id=$1 ORDER BY o.created_at DESC LIMIT 100`,[u.id])]);return NextResponse.json({mode:"INTERNAL_MARKET_REFERENCE",enabled:process.env.KM_STOCK_INTERNAL_TRADING_ENABLED==="true",balanceKrw:Number(w.rows[0]?.balance||0),positions:p.rows,orders:o.rows},{headers:{"Cache-Control":"no-store"}})}catch(e){console.error("KM_STOCK_QUERY_FAILED",{error:e instanceof Error?e.message:String(e)});return NextResponse.json({error:"STOCK_SERVICE_UNAVAILABLE",message:"주식 주문 서버를 확인할 수 없습니다."},{status:503})}}
export async function POST(req:Request){const u=await currentUser();if(!u?.id)return NextResponse.json({error:"LOGIN_REQUIRED"},{status:401});return executeStockOrder(req,u.id)}
