-- Alarm 1 becomes Monday-Friday and alarm 2 is the weekend. What was set
-- before is split between them, so it keeps ringing on the same days.
INSERT INTO alarms (id, time, enabled, sound_path, days)
  SELECT 2, time, enabled AND (instr(days, '0') > 0 OR instr(days, '6') > 0), sound_path,
    CASE WHEN instr(days, '0') > 0 AND instr(days, '6') = 0 THEN '0'
         WHEN instr(days, '6') > 0 AND instr(days, '0') = 0 THEN '6'
         ELSE '06' END
  FROM alarms WHERE id = 1;
UPDATE alarms SET days = replace(replace(days, '0', ''), '6', '') WHERE id = 1;
UPDATE alarms SET days = '12345', enabled = 0 WHERE id = 1 AND days = '';
