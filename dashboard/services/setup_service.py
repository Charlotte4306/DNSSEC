"""Fixed public setup inspection, serialized with measurements; no bootstrap action."""
from datetime import datetime,timezone
from dashboard.services.docker_runner import APIError

class SetupService:
    def __init__(self,lab):self.lab=lab
    def inspect(self):
        def operation():
            before=self.lab.runner.snapshot()
            data=self.lab.runner.setup_snapshot()
            if not isinstance(data,dict) or data.get('kind')!='public_setup_snapshot' or not isinstance(data.get('zones'),list) or not isinstance(data.get('links'),list):
                raise APIError('INVALID_SETUP_OUTPUT','Không đọc được snapshot thiết lập công khai.',502)
            configs={}
            for service in ['secure','plain']:
                configs[service]=self.lab.runner.command(['exec','-T',service,'cat',f'/app/conf/{service}.conf'],timeout=6)
            after=self.lab.runner.snapshot()
            data.update(configs=configs,consistent=before==after,revision=before['changed_at'],observed_by_api_at=datetime.now(timezone.utc).isoformat())
            return data
        return self.lab.exclusive('setup.inspect',operation)
