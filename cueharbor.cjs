#!/usr/bin/env node
'use strict';
const fs = require('node:fs');
const {parseArgs} = require('node:util');
const {readCaptions, selectRole, toSrt, MAX_BYTES} = require('./cueharbor.js');
const usage = 'Usage: node cueharbor.cjs [--encoding gb18030|big5] [--role 旦] FILE.srt|FILE.vtt\nWrites UTF-8 SRT to standard output.';
try {
  const {values, positionals} = parseArgs({allowPositionals:true, options:{
    encoding:{type:'string'}, role:{type:'string'}, help:{type:'boolean',short:'h'}
  }});
  if (values.help) console.log(usage);
  else {
    if (positionals.length !== 1) throw Error(usage);
    const name = positionals[0];
    const fd = fs.openSync(name, fs.constants.O_RDONLY | (fs.constants.O_NONBLOCK || 0));
    let bytes;
    try {
      const stat = fs.fstatSync(fd);
      if (!stat.isFile() || stat.size > MAX_BYTES) throw Error('Expected a regular subtitle file up to 6 MB.');
      bytes = Buffer.alloc(MAX_BYTES + 1);
      let read = 0, next = 0;
      while (read < bytes.length && (next = fs.readSync(fd, bytes, read, bytes.length - read, null))) read += next;
      bytes = bytes.subarray(0, read);
    } finally { fs.closeSync(fd); }
    const {cues} = readCaptions(bytes, {format:/\.vtt$/i.test(name) ? 'vtt' : 'srt', legacy:values.encoding});
    const selected = selectRole(cues, values.role);
    if (!selected.length) throw Error('No cues matched that role.');
    process.stdout.write(toSrt(selected));
  }
} catch (error) {
  console.error('CueHarbor: ' + error.message);
  process.exitCode = 1;
}
