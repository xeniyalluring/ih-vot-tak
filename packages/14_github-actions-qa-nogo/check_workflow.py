#!/usr/bin/env python3
"""Static checks for the IH VOT TAK PostgreSQL workflow."""
from pathlib import Path
import sys
try:
 import yaml
except ImportError:
 print('ERROR: PyYAML required: pip install pyyaml'); sys.exit(2)
p=Path(__file__).parent/'.github/workflows/postgres-restore.yml'
try:
 # BaseLoader preserves the YAML key 'on' as a string.
 data=yaml.load(p.read_text(encoding='utf-8'),Loader=yaml.BaseLoader)
 assert isinstance(data,dict)
 assert 'on' in data and {'push','pull_request','workflow_dispatch'} <= set(data['on'])
 assert data.get('permissions')=={'contents':'read'}
 job=data['jobs']['restore']
 assert job['runs-on']=='ubuntu-latest'
 assert job['services']['postgres']['image'].startswith('postgres:17')
 assert 'pg_isready' in job['services']['postgres']['options']
 assert any('bash restore-ci.sh' in s.get('run','') for s in job['steps'])
 assert (p.parent.parent.parent/'restore-ci.sh').exists()
 print('PASS: YAML structure and required CI safeguards')
except (AssertionError,KeyError,TypeError,yaml.YAMLError) as e:
 print('FAIL: invalid workflow configuration',e);sys.exit(1)
