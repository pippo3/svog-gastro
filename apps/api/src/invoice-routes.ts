import type {Express,Request} from 'express';
import type {AdminUser} from '@svog/shared';
import {z} from 'zod';
import {InvoiceError,type createInvoiceService} from './invoices.js';
export interface InvoiceRouteContext {
 authorize:(req:Request)=>AdminUser;
 financialClock:()=>void;
 mutate:(req:Request,scope:string,fn:()=>unknown)=>unknown;
 audit:(actor:string,action:string,id:string,reason?:string)=>unknown;
}
const text=z.string().trim().min(1).max(200);
const person=text;
const month=z.string().regex(/^[1-9][0-9]{3}-(0[1-9]|1[0-2])$/);
const billing=z.object({street:text,postalCode:z.string().trim().min(1).max(20),city:text,country:text.optional(),email:z.union([z.literal(''),z.email().max(254)]).optional()}).strict();
/** Mounted behind the application's common same-origin and local-mode guards. */
export function mountInvoiceRoutes(app:Express,service:ReturnType<typeof createInvoiceService>,context:InvoiceRouteContext){
 const authorize=(req:Request)=>{const actor=context.authorize(req);if(actor.role!=='board'&&actor.role!=='cashier')throw new InvoiceError(403,'FORBIDDEN','Keine Berechtigung.');return actor;};
 app.get('/api/v1/admin/invoices',(req,res)=>{authorize(req);res.set('Cache-Control','no-store').json({invoices:service.list(req.query.personId===undefined?undefined:person.parse(req.query.personId))});});
 app.get('/api/v1/admin/invoices/preview',(req,res)=>{authorize(req);const input=z.object({personId:person,month}).strict().parse(req.query);res.set('Cache-Control','no-store').json(service.preview(input.personId,input.month));});
 app.get('/api/v1/admin/invoices/:id/pdf',(req,res)=>{authorize(req);const id=text.parse(req.params.id),invoice=service.detail(id);res.set({'Cache-Control':'no-store','Content-Type':'application/pdf','Content-Disposition':`attachment; filename="${invoice.number.replace(/[^A-Za-z0-9_-]/g,'')}.pdf"`}).send(service.pdf(id));});
 app.get('/api/v1/admin/invoices/:id',(req,res)=>{authorize(req);res.set('Cache-Control','no-store').json(service.detail(text.parse(req.params.id)));});
 app.post('/api/v1/admin/invoices',async(req,res)=>{const actor=authorize(req);const input=z.object({personId:person,month,previewToken:z.string().regex(/^[a-f0-9]{64}$/)}).strict().parse(req.body);const key=z.string().regex(/^[\x21-\x7e]{16,128}$/).parse(req.get('Idempotency-Key'));context.financialClock();const invoice=await service.issue(input.personId,input.month,key,actor.id,input.previewToken);res.set('Cache-Control','no-store').json({invoice});});
 app.post('/api/v1/admin/invoices/:id/cancel',(req,res)=>{const actor=authorize(req),id=text.parse(req.params.id),input=z.object({reason:z.string().trim().min(1).max(1000)}).strict().parse(req.body);context.financialClock();const result=context.mutate(req,'invoice.cancel:'+actor.id+':'+id,()=>{const invoice=service.cancel(id,input.reason);context.audit(actor.id,'invoice.cancel',id,input.reason);return {invoice};});res.set('Cache-Control','no-store').json(result);});
 app.get('/api/v1/admin/people/:id/billing',(req,res)=>{authorize(req);res.set('Cache-Control','no-store').json({profile:service.billing(text.parse(req.params.id))});});
 app.patch('/api/v1/admin/people/:id/billing',(req,res)=>{const actor=authorize(req),id=text.parse(req.params.id),profile=service.saveBilling(id,billing.parse(req.body));context.audit(actor.id,'person.billing',id);res.set('Cache-Control','no-store').json({profile});});
}