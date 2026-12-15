import { expect, test } from '@jest/globals';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SourceMapConsumer } from 'source-map';
import compile, { resolveFile } from '../lib/index.js';

const fixtures = path.resolve(path.dirname(fileURLToPath(import.meta.url)), 'fixtures');

test('Test compile with sourcemap', async ()=> {
  const file = path.resolve(fixtures, 'input/test.js');
  const output = path.resolve(fixtures, 'output/test.js');
  const data = fs.readFileSync(file, 'utf-8');
  const result = await compile(data, { file, output, sourceMap: true });
  // fs.writeFileSync(output, result.code);
  // fs.writeFileSync(output + '.map', result.map);
  expect(result.code).toBe(fs.readFileSync(output, 'utf-8'));
  expect(JSON.parse(result.map.toString()).mappings).toBe(JSON.parse(fs.readFileSync(`${output}.map`, 'utf-8')).mappings);
});

test('Test sourcemap positions map back to the original columns', async ()=> {
  const file = path.resolve(fixtures, 'input/test.js');
  const output = path.resolve(fixtures, 'output/test.js');
  const result = await compile('let a;\n  let = = 2;', { file, output, sourceMap: true });
  const position = await SourceMapConsumer.with(result.map.toString(), null, (consumer) => {
    return consumer.originalPositionFor({ line: 2, column: 8 });
  });
  expect(position).toMatchObject({ source: '../input/test.js', line: 2, column: 8 });
});

test('Test sourcemap positions map through input sourcemaps', async ()=> {
  const file = path.resolve(fixtures, 'input/test.js');
  const output = path.resolve(fixtures, 'output/test.js');
  const coffee = path.resolve(fixtures, 'input/coffee/coffee.js');
  const result = await compile(`// @prepros-prepend 'coffee/coffee.js'`, { file, output, sourceMap: true });
  const code = fs.readFileSync(coffee, 'utf-8').split('\n')[3];
  const line = result.code.split('\n').indexOf(code) + 1;
  const columns = [...code].map((_, column) => column).filter((column) => code[column] !== ' ');
  const expected = await SourceMapConsumer.with(fs.readFileSync(`${coffee}.map`, 'utf-8'), null, (consumer) => {
    return columns.map((column) => consumer.originalPositionFor({ line: 4, column })).map(({ line, column }) => [line, column]);
  });
  const actual = await SourceMapConsumer.with(result.map.toString(), null, (consumer) => {
    return columns.map((column) => consumer.originalPositionFor({ line, column })).map(({ line, column }) => [line, column]);
  });
  expect(actual).toEqual(expected);
});

test('Test compile without sourcemap', async ()=> {
  const file = path.resolve(fixtures, 'input/test.js');
  const output = path.resolve(fixtures, 'output/test-no-map.js');
  const data = fs.readFileSync(file, 'utf-8');
  const result = await compile(data, { file, output, sourceMap: false });
  // fs.writeFileSync(output, result.code);
  expect(result.code).toBe(fs.readFileSync(output, 'utf-8'));
});

test('Test infinite loop', async ()=> {
  const file = path.resolve(fixtures, 'input/test.js');
  const output = path.resolve(fixtures, 'output/test.js');
  await expect(compile(`//@append test.js`, { file, output, sourceMap: true })).rejects.toEqual(
    new Error('`test.js` can not be appended/prepended to itself')
  );
});

test('Test invalid include', async ()=> {
  const file = path.resolve(fixtures, 'input/test.js');
  const output = path.resolve(fixtures, 'output/test.js');
  await expect(compile(`//@append test/bogus.js`, { file, output, sourceMap: true })).rejects.toEqual(
    new Error('Unable to find the included file `test/bogus.js`')
  );
});

test('Test error line and file', async ()=> {
  const file = path.resolve(fixtures, 'input/test.js');
  const output = path.resolve(fixtures, 'output/test.js');
  try {
    await compile(`\n\n\n\n//@append test/bogus.js`, { file, output, sourceMap: true });
    await expect(true).toBe(false);
  } catch(err) {
    expect(err.message).toBe('Unable to find the included file `test/bogus.js`');
    expect(err.file).toBe(file);
    expect(err.column).toBe(1);
    expect(err.line).toBe(5);
  }
});

test('Test parent import', async ()=> {
  const file = path.resolve(fixtures, 'input/parent-import.js');
  const output = path.resolve(fixtures, 'output/parent-import.js');
  expect.assertions(2);
  try {
    await compile(fs.readFileSync(file, 'utf-8'), { file, output });
  } catch (err) {
    expect(err.message).toBe('`parent-importer.js` can not append/prepend the parent file `parent-import.js`');
    expect(err.line).toBe(5);
  }
});

test('Test no `file` option', async ()=> {
  await expect(compile('', { output: 'abc.js' })).rejects.toEqual(
    new Error('`file` is required')
  );
});

test('Test no `output` option', async ()=> {
  await expect(compile('', { file: 'abc.js' })).rejects.toEqual(
    new Error('`output` is required')
  );
});

test('Test no `code` option', async ()=> {
  await expect(compile(null, { file: 'abc.js', output: 'def.js' })).rejects.toEqual(
    new Error('`code` must be a string')
  );
});

test('Test empty `code` option', async ()=> {
  const { map, code } = await compile('', { file: 'abc.js', output: 'def.js' });
  expect(code).toBeDefined();
  expect(map).toBe(null);
});

test('Test no options', async ()=> {
  expect.assertions(1);
  try {
    await compile('');
  } catch (err) {
    expect(err).toBeTruthy();
  }
});

test('Test sources report the output lines of each concatenated file', async ()=> {
  const file = path.resolve(fixtures, 'input/test.js');
  const output = path.resolve(fixtures, 'output/test.js');
  const coffee = path.resolve(fixtures, 'input/coffee/coffee.js');
  const code = `// @prepros-prepend 'coffee/coffee.js'\nconsole.log('entry');`;

  for(const sourceMap of [true, false]) {
    const result = await compile(code, { file, output, sourceMap });
    const lines = result.code.split('\n');
    const coffeeLines = fs.readFileSync(coffee, 'utf-8').split('\n').filter((line)=> !line.includes('sourceMappingURL='));
    expect(result.sources).toEqual([
      { file: coffee, start: 1, end: coffeeLines.length },
      { file, start: coffeeLines.length + 1, end: coffeeLines.length + 1 }
    ]);
    expect(lines.slice(0, coffeeLines.length)).toEqual(coffeeLines);
    expect(lines[coffeeLines.length]).toBe(`console.log('entry');`);
  }
});

test('Test sources skip files without output lines when joining with a sourcemap', async ()=> {
  const file = path.resolve(fixtures, 'input/test.js');
  const output = path.resolve(fixtures, 'output/test.js');
  const result = await compile(`// @prepros-prepend 'test-a.js'`, { file, output, sourceMap: true });
  expect(result.sources.map((source)=> source.file)).toEqual([path.resolve(fixtures, 'input/test-a.js')]);
});

test('Test the `resolve` option finds appended and prepended files', async ()=> {
  const file = path.resolve(fixtures, 'input/test.js');
  const output = path.resolve(fixtures, 'output/test.js');
  const calls = [];
  const resolve = async (request, context)=> {
    calls.push({ request, ...context });
    return resolveFile(request.replace('renamed-', 'test-'), context);
  };
  const result = await compile(`// @prepros-prepend 'renamed-a.js'`, { file, output, rootDir: fixtures, resolve });
  expect(result.sources.map((source)=> source.file)).toEqual([path.resolve(fixtures, 'input/test-a.js'), file]);
  expect(calls).toEqual([{ request: 'renamed-a.js', baseDir: path.dirname(file), rootDir: fixtures }]);
});

test('Test the `resolve` option reports files it does not find', async ()=> {
  const file = path.resolve(fixtures, 'input/test.js');
  const output = path.resolve(fixtures, 'output/test.js');
  const resolve = async ()=> undefined;
  await expect(compile(`// @prepros-prepend 'test-a.js'`, { file, output, resolve })).rejects.toThrow(
    'Unable to find the included file `test-a.js`'
  );
});

test('Test `resolveFile` finds a file or its partial', async ()=> {
  const baseDir = path.resolve(fixtures, 'input');
  expect(await resolveFile('test-a', { baseDir, rootDir: fixtures })).toBe(path.resolve(baseDir, 'test-a.js'));
  expect(await resolveFile('missing.js', { baseDir, rootDir: fixtures })).toBeUndefined();
});
