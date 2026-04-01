ALTER TABLE placement.tech_status_live_probes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tech_status_live_probes_service_all ON placement.tech_status_live_probes;
CREATE POLICY tech_status_live_probes_service_all
ON placement.tech_status_live_probes
FOR ALL
USING (placement.is_service_context())
WITH CHECK (placement.is_service_context());

DROP POLICY IF EXISTS tech_status_live_probes_select_access ON placement.tech_status_live_probes;
CREATE POLICY tech_status_live_probes_select_access
ON placement.tech_status_live_probes
FOR SELECT
USING (placement.is_platform_admin_claim());
