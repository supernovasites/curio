CREATE TABLE IF NOT EXISTS return_lead_history (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 lead_id TEXT NOT NULL REFERENCES availability_leads(id) ON DELETE CASCADE,
 stage TEXT NOT NULL CHECK(stage IN ('principal','pendentes','interessados','sem_interesse','sem_resposta','reservas')),
 user_id TEXT REFERENCES users(id),
 notes TEXT NOT NULL DEFAULT '',
 changed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS return_lead_history_lead ON return_lead_history(lead_id,id);
CREATE TRIGGER IF NOT EXISTS availability_lead_initial_history
AFTER INSERT ON availability_leads
BEGIN
 INSERT INTO return_lead_history(lead_id,stage,changed_at)
 VALUES(NEW.id,'principal',NEW.created_at);
END;
INSERT INTO return_lead_history(lead_id,stage,notes,changed_at)
 SELECT id,'principal','Cadastro registrado na homepage',created_at
 FROM availability_leads
 WHERE NOT EXISTS (SELECT 1 FROM return_lead_history h WHERE h.lead_id=availability_leads.id);
INSERT INTO return_lead_history(lead_id,stage,user_id,notes,changed_at)
 SELECT l.id,'pendentes',l.contacted_by,'Mensagem enviada pelo WhatsApp',l.contacted_at
 FROM availability_leads l
 WHERE l.contacted_at IS NOT NULL
   AND l.stage<>'principal'
   AND NOT EXISTS (SELECT 1 FROM return_lead_history h WHERE h.lead_id=l.id AND h.stage='pendentes');
INSERT INTO return_lead_history(lead_id,stage,user_id,notes,changed_at)
 SELECT l.id,l.stage,a.user_id,l.notes,a.created_at
 FROM availability_leads l
 JOIN audit a ON a.entity_id=l.id
 WHERE l.stage IN ('interessados','sem_interesse','sem_resposta','reservas')
   AND a.id=(SELECT MAX(a2.id) FROM audit a2 WHERE a2.entity_id=l.id AND a2.action IN ('classificou_retorno','marcou_reserva_retorno'))
   AND NOT EXISTS (SELECT 1 FROM return_lead_history h WHERE h.lead_id=l.id AND h.stage=l.stage);
