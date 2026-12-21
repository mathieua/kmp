-- Weekdays the alarm rings on, as digits (0 = Sunday ... 6 = Saturday).
-- Existing alarms have always rung every day, so they keep doing that.
ALTER TABLE alarms ADD COLUMN days TEXT NOT NULL DEFAULT '0123456';
