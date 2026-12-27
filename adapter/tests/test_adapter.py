"""Windows: python -B -m unittest discover -s adapter/tests -v (no real service needed)."""
import json
import os
from pathlib import Path
import struct
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

ADAPTER = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ADAPTER))


class PortableAdapter(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory(dir=Path(__file__).parent)
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name) / '测试 root'
        self.rt = self.root / 'runtime'
        (self.rt/'strata_control').mkdir(parents=True)
        (self.rt/'strata_control/__init__.py').touch()
        (self.rt/'strata_control/qwen4_family.py').write_text('''
GGUF_PROFILE_FILE = 'expert-profile-40x256.bin'
ARCH = 'qwen4exp'
def gguf_engine_args(trunk, ple, *, pack, profile, ctx, kv, backend, vram_gb, ram_gb):
    return [trunk,ple,pack,profile,'--vram-reserve-mib','0','--prefill','0','--spec','0','--expert-cache','auto']
def effort_keys(effort): return dict(effort=effort)
''', encoding='utf8')
        (self.rt/'serve').mkdir()
        (self.rt/'serve/__init__.py').touch()
        (self.rt/'serve/server.py').write_text("def engine_args(cfg,exe,announce): return [cfg['model_name'],*cfg['args']]", encoding='utf8')
        for name in ('worker','manage','sampling','options'):
            (self.rt/f'{name}.py').write_text('raise AssertionError("shadow")', encoding='utf8')
        self.cfg = self.root/'config/service.json'
        self.models = []
        self.model('My.Custom', self.root.parent/'权重 A')

    def model(self, key, folder):
        (folder/'pack').mkdir(parents=True)
        for name in ('pack/dense.bin','pack/index.txt','expert-profile-40x256.bin'):
            (folder/name).write_bytes(b'data')
        (folder/'trunk40.gguf').write_bytes(b'GGUF' + b'general.architecture' + struct.pack('<IQ',8,8) + b'qwen4exp')
        ple = self.root.parent/f'{key} shard.gguf'
        ple.write_bytes(b'GGUFper_layer_token_embd.weight')
        self.models.append(dict(id=key, label='模型 '+key, dir=str(folder), ple=str(ple)))

    def env(self):
        return dict(DSH_STRATA_ROOT=str(self.root), DSH_STRATA_CATALOG=json.dumps(self.models, ensure_ascii=False))

    def cli(self, action, config=None, ok=True):
        p = subprocess.run([sys.executable,'-E','-s','-B','-X','utf8',str(ADAPTER/'manage.py'),action],
                           env={**os.environ, **self.env()}, cwd=self.root.parent,
                           input=json.dumps(config) if config is not None else '', capture_output=True, encoding='utf8', timeout=10)
        self.assertEqual(p.returncode, 0 if ok else 1, p.stderr+p.stdout)
        result = json.loads(p.stdout)
        self.assertEqual(result['ok'], ok)
        return result

    def test_fresh_preview_and_save(self):
        self.models.insert(0, dict(self.models[0],id='missing',dir=str(self.root/'missing')))
        status = self.cli('status')
        c = status['config']
        self.assertEqual((c['model'],c['access'],c['port']), ('My.Custom','local',8095))
        self.assertEqual(status['models'], [dict(id='My.Custom',label='模型 My.Custom')])
        self.assertTrue(all((self.root/name).is_dir() for name in ('run','logs','config')))
        preview = self.cli('preview', c)
        self.assertIn('My.Custom', preview['command'])
        self.assertIn(self.models[1]['ple'], preview['command'])
        self.assertIn('127.0.0.1', preview['serverCommand'])
        self.assertFalse(self.cfg.exists())
        self.cli('save', c)
        self.assertEqual(json.loads(self.cfg.read_text(encoding='utf8')), c)

    def test_stale_config_and_missing_catalog_entry(self):
        self.cli('save')
        self.models.clear()
        status = self.cli('status')
        self.assertEqual(status['config']['model'], 'My.Custom')
        self.assertEqual(status['models'], [])
        for action in ('start','save','preview'):
            self.assertIn('model', self.cli(action,ok=False)['error'])
        self.model('replacement',self.root/'new')
        self.cli('save', dict(status['config'],model='replacement'))
        self.assertEqual(self.cli('status')['config']['model'], 'replacement')

    def test_missing_model_and_malformed_catalog(self):
        c = self.cli('status')['config']
        del c['model']
        self.cfg.write_text(json.dumps(c), encoding='utf8')
        self.assertEqual(self.cli('status')['config']['model'], '')
        self.cli('save',ok=False)
        self.models[0]['dir'] = 'relative'
        self.cli('status',ok=False)
        self.cli('logs')

    def test_geometry_not_file_size(self):
        trunk = Path(self.models[0]['dir'])/'trunk40.gguf'
        trunk.write_bytes(trunk.read_bytes().replace(b'qwen4exp',b'other123'))
        self.assertEqual(self.cli('status')['config']['model'], '')
        self.cli('preview',dict(self.cli('status')['config'],model='My.Custom'),ok=False)

    def test_legacy_writeback_only_in_legacy_layout(self):
        self.model('qwen4-base', self.root/'models/base')
        self.model('qwen4-heretic', self.root/'new')
        c = self.cli('status')['config']
        for alias, stored in [('base','base'),('heretic','qwen4-heretic')]:
            self.cli('save', dict(c,model=alias))
            self.assertEqual(json.loads(self.cfg.read_text(encoding='utf8'))['model'],stored)
            self.assertEqual(self.cli('status')['config']['model'],'qwen4-'+alias)

    def test_probe_timeout_and_residency_override(self):
        with patch.dict(os.environ, **self.env()), patch.dict(sys.modules), patch.object(sys, 'path', sys.path.copy()):
            import manage as m
            with patch.object(m.subprocess,'run',side_effect=subprocess.TimeoutExpired('smi',2)) as probe:
                self.assertIsNone(m.hardware()['vram_gb'])
                exe = Path(probe.call_args.args[0][0])
                self.assertTrue(exe.is_absolute())
                self.assertEqual(exe.parent,Path(probe.call_args.kwargs['cwd']))
                self.assertEqual(exe.name,'nvidia-smi.exe')
            c = dict(m.saved_config(),context=200000)
            totals = dict(vram_gb=None,ram_gb=32)
            with patch.object(m,'hardware',side_effect=AssertionError('worker must use launch snapshot')):
                self.assertEqual(m.plan(c,totals)[0]['args'][-2:], ['--kv-resident','32768'])
                self.assertNotIn('--kv-resident',m.plan(c,dict(totals,ram_gb=8))[0]['args'])
                self.assertNotIn('--kv-resident',m.plan(dict(c,kvGrow=True),totals)[0]['args'])
                self.assertEqual(m.plan(dict(c,kvResident=24576),totals)[0]['args'][-2:], ['--kv-resident','24576'])

    def test_active_stop_and_child_environment(self):
        with patch.dict(os.environ, **self.env(), DSH_OTHER='excluded'), patch.dict(sys.modules), patch.object(sys, 'path', sys.path.copy()):
            import manage as m
            import worker
            self.assertEqual(Path(worker.__file__).parent,ADAPTER)
            with patch.object(sys,'argv',['manage.py','cmd','My.Custom','32k']), patch.object(m,'start') as start:
                m.dispatch('cmd')
                cmd = start.call_args.args[0]
                self.assertEqual((cmd['model'],cmd['context']), ('My.Custom',32768))
            old = dict(m.saved_config(), model='heretic')
            m.write(m.STATE, dict(active=old, state='ready', token='old-token', pid=123))
            with m.lock('worker.lock') as free, patch.object(m,'probe',side_effect=[
                    dict(status='ok',loaded=True),dict(data=[dict(id='qwen4-heretic',limit=dict(context=old['context']))])]):
                self.assertTrue(free)
                status=m.status()
                self.assertEqual((status['active']['model'],status['state']), ('qwen4-heretic','ready'))
                m.dispatch('stop')
                self.assertEqual(m.read(m.RUN/'stop.json'), {'token':'old-token'})
            with patch.object(m.subprocess,'Popen') as spawn, patch.object(m.socket,'socket'), patch.object(m,'hardware',return_value=dict(vram_gb=16,ram_gb=32)):
                spawn.return_value.poll.return_value = 1
                with self.assertRaisesRegex(RuntimeError,'启动失败'):
                    m.start(m.saved_config())
                args,kwargs = spawn.call_args
                self.assertEqual(m.read(m.RUN/'launch.json')['hardware'],m.hardware())
                self.assertIn(str(ADAPTER/'manage.py'),args[0])
                self.assertNotIn('DSH_OTHER',kwargs['env'])
                for k,v in self.env().items(): self.assertEqual(kwargs['env'][k],v)
