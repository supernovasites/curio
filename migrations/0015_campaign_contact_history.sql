CREATE TABLE IF NOT EXISTS campaign_contact_history (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 contact_id TEXT NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
 status TEXT NOT NULL CHECK(status IN ('nao_contatado','aguardando','interessado','sem_interesse','sem_resposta','reserva_realizada')),
 campaign_id TEXT REFERENCES campaigns(id),
 user_id TEXT REFERENCES users(id),
 notes TEXT NOT NULL DEFAULT '',
 changed_at TEXT DEFAULT CURRENT_TIMESTAMP,
 source_key TEXT UNIQUE
);
CREATE INDEX IF NOT EXISTS campaign_contact_history_contact ON campaign_contact_history(contact_id,id);
INSERT OR IGNORE INTO campaign_contact_history(contact_id,status,notes,changed_at,source_key)
 SELECT id,'nao_contatado','Cadastro inicial na base',NULLIF(registered_at,''),'initial:'||id FROM contacts;
INSERT OR IGNORE INTO campaign_contact_history(contact_id,status,campaign_id,user_id,notes,changed_at,source_key)
 SELECT contact_id,'aguardando',campaign_id,CASE WHEN status='aguardando' THEN updated_by ELSE NULL END,'Mensagem aberta no WhatsApp',sent_at,'legacy-send:'||campaign_id||':'||contact_id
 FROM interactions i WHERE sent_at IS NOT NULL AND NOT EXISTS(SELECT 1 FROM campaign_contact_history h WHERE h.contact_id=i.contact_id AND h.campaign_id=i.campaign_id AND h.source_key IS NULL);
INSERT OR IGNORE INTO campaign_contact_history(contact_id,status,campaign_id,user_id,notes,changed_at,source_key)
 SELECT contact_id,status,campaign_id,updated_by,notes,updated_at,'legacy-state:'||campaign_id||':'||contact_id
 FROM interactions i WHERE status NOT IN ('nao_contatado','aguardando') AND NOT EXISTS(SELECT 1 FROM campaign_contact_history h WHERE h.contact_id=i.contact_id AND h.campaign_id=i.campaign_id AND h.source_key IS NULL);
CREATE TRIGGER IF NOT EXISTS campaign_history_contact_insert AFTER INSERT ON contacts BEGIN
 INSERT OR IGNORE INTO campaign_contact_history(contact_id,status,notes,changed_at,source_key) VALUES(NEW.id,'nao_contatado','Cadastro inicial na base',COALESCE(NULLIF(NEW.registered_at,''),CURRENT_TIMESTAMP),'initial:'||NEW.id);
END;
CREATE TRIGGER IF NOT EXISTS campaign_history_interaction_insert AFTER INSERT ON interactions WHEN NEW.status<>'nao_contatado' BEGIN
 INSERT INTO campaign_contact_history(contact_id,status,campaign_id,user_id,notes,changed_at) VALUES(NEW.contact_id,NEW.status,NEW.campaign_id,NEW.updated_by,CASE WHEN NEW.status='aguardando' THEN 'Mensagem aberta no WhatsApp' ELSE NEW.notes END,NEW.updated_at);
END;
CREATE TRIGGER IF NOT EXISTS campaign_history_interaction_update AFTER UPDATE OF status ON interactions WHEN OLD.status<>NEW.status BEGIN
 INSERT INTO campaign_contact_history(contact_id,status,campaign_id,user_id,notes,changed_at) VALUES(NEW.contact_id,NEW.status,NEW.campaign_id,NEW.updated_by,CASE WHEN NEW.status='aguardando' THEN 'Mensagem aberta no WhatsApp' WHEN NEW.status='nao_contatado' THEN 'Devolvido à principal' ELSE NEW.notes END,NEW.updated_at);
END;