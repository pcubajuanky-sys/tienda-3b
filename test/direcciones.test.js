// test/direcciones.test.js — pruebas de direcciones.js (modulo puro, sin navegador).
// Se corre desde la raiz del repo con: node --test
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const sandbox = { window: {} };
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'direcciones.js'), 'utf8'), sandbox);
const { normalizar, mismaDireccion, cargar, guardar, MAX, esSinNumero, componer, partir, validar } = sandbox.window.Direcciones;

const CASA = { etiqueta: 'Casa', nombre: 'Ana', tel: '55551234', dir: 'Calle 1 #2', horario: 'en la tarde' };
const TRABAJO = { etiqueta: 'Trabajo', nombre: 'Ana', tel: '55551234', dir: 'Avenida 3', horario: 'en la mañana' };

test('normalizar recorta espacios y deja los cinco campos', () => {
  const d = normalizar({ etiqueta: '  Casa  ', nombre: ' Ana ', tel: ' 5555 ', dir: '  Calle 1  #2 ', horario: ' en la tarde ' });
  assert.strictEqual(d.etiqueta, 'Casa');
  assert.strictEqual(d.nombre, 'Ana');
  assert.strictEqual(d.tel, '5555');
  assert.strictEqual(d.dir, 'Calle 1 #2');
  assert.strictEqual(d.horario, 'en la tarde');
});

test('normalizar aguanta basura sin lanzar', () => {
  const d = normalizar(null);
  assert.strictEqual(d.etiqueta, '');
  assert.strictEqual(d.dir, '');
  const e = normalizar({ dir: 12345 });
  assert.strictEqual(e.dir, '12345');
});

test('normalizar recorta lo larguisimo: nadie tiene una direccion de mil letras', () => {
  const d = normalizar({ etiqueta: 'a'.repeat(50), dir: 'b'.repeat(500) });
  assert.strictEqual(d.etiqueta.length, 20);
  assert.strictEqual(d.dir.length, 120);
});

test('mismaDireccion ignora mayusculas, acentos y espacios de sobra', () => {
  assert.ok(mismaDireccion({ dir: 'Calle Martí  #5' }, { dir: 'calle marti #5' }));
  assert.ok(!mismaDireccion({ dir: 'Calle 1' }, { dir: 'Calle 2' }));
});

test('mismaDireccion con una direccion vacia da false: no se confunden dos vacias', () => {
  assert.ok(!mismaDireccion({ dir: '' }, { dir: '' }));
});

test('cargar lee la lista y descarta lo que no sirve', () => {
  const lista = cargar(JSON.stringify([CASA, { dir: '' }, 'basura', null, TRABAJO]));
  assert.strictEqual(lista.length, 2);
  assert.strictEqual(lista[0].etiqueta, 'Casa');
  assert.strictEqual(lista[1].etiqueta, 'Trabajo');
});

test('cargar con texto roto, vacio o ausente devuelve una lista vacia', () => {
  assert.strictEqual(cargar('{no es json').length, 0);
  assert.strictEqual(cargar('').length, 0);
  assert.strictEqual(cargar(null).length, 0);
  assert.strictEqual(cargar('{"no":"es un array"}').length, 0);
});

test('guardar pone la nueva primero', () => {
  const lista = guardar([CASA], TRABAJO);
  assert.strictEqual(lista.length, 2);
  assert.strictEqual(lista[0].etiqueta, 'Trabajo');
  assert.strictEqual(lista[1].etiqueta, 'Casa');
});

test('guardar la MISMA direccion la actualiza en vez de duplicarla', () => {
  const lista = guardar([CASA], { etiqueta: 'Mi casa', nombre: 'Ana Luisa', tel: '999', dir: 'calle 1 #2', horario: 'a cualquier hora' });
  assert.strictEqual(lista.length, 1);
  assert.strictEqual(lista[0].etiqueta, 'Mi casa');
  assert.strictEqual(lista[0].nombre, 'Ana Luisa');
});

test('guardar sin direccion no cambia nada: no se guarda una ficha vacia', () => {
  const lista = guardar([CASA], { etiqueta: 'Vacia', dir: '   ' });
  assert.strictEqual(lista.length, 1);
  assert.strictEqual(lista[0].etiqueta, 'Casa');
});

test('guardar sin etiqueta la inventa con la direccion, para que el boton diga algo', () => {
  const lista = guardar([], { dir: 'Calle Nueva 7', nombre: 'Ana' });
  assert.strictEqual(lista.length, 1);
  assert.ok(lista[0].etiqueta.length > 0, 'la etiqueta no puede quedar vacia');
});

test('guardar nunca pasa del tope: la mas vieja se cae', () => {
  let lista = [];
  for (let i = 1; i <= MAX + 2; i++) lista = guardar(lista, { etiqueta: 'D' + i, dir: 'Calle ' + i });
  assert.strictEqual(lista.length, MAX);
  assert.strictEqual(lista[0].etiqueta, 'D' + (MAX + 2));   // la ultima guardada va primero
  assert.ok(!lista.some((d) => d.etiqueta === 'D1'), 'la mas vieja tenia que caerse');
});

test('guardar NO toca la lista que recibe', () => {
  const original = [CASA];
  guardar(original, TRABAJO);
  assert.strictEqual(original.length, 1);
  assert.strictEqual(original[0].etiqueta, 'Casa');
});
// ── Formulario de dirección (2026-12-02) ─────────────────────────────────────────────

test('componer: calle, número, entre calles y referencia en una sola línea', () => {
  assert.strictEqual(
    componer({ calle: 'Calle 76', numero: '5517', entre: '55 y 57', referencia: 'frente al parque' }),
    'Calle 76 #5517 entre 55 y 57 (frente al parque)',
  );
  assert.strictEqual(componer({ calle: 'Calle 76', numero: '5517', entre: '55 y 57' }), 'Calle 76 #5517 entre 55 y 57');
  assert.strictEqual(componer({ calle: 'Calle 76', numero: '#5517', entre: '55 y 57' }), 'Calle 76 #5517 entre 55 y 57');
});

test('componer: «S/N» y «sin numero» se escriben igual y sin almohadilla', () => {
  assert.strictEqual(componer({ calle: 'Calle 12', numero: 'S/N', entre: '3 y 5' }), 'Calle 12 S/N entre 3 y 5');
  assert.strictEqual(componer({ calle: 'Calle 12', numero: 'sin numero', entre: '3 y 5' }), 'Calle 12 S/N entre 3 y 5');
  assert.ok(esSinNumero('s/n') && esSinNumero('S/N') && esSinNumero('sin número'));
});

test('componer: con «No las sé» no meten entrecalles y sí la referencia', () => {
  assert.strictEqual(
    componer({ calle: 'Calle 76', numero: '5517', entre: '55 y 57', sinEntre: true, referencia: 'al lado de la bodega' }),
    'Calle 76 #5517 (al lado de la bodega)',
  );
});

test('partir: dirección del formato nuevo vuelve a sus partes', () => {
  const p = partir('Calle 76 #5517 entre 55 y 57 (frente al parque)');
  assert.strictEqual(p.calle, 'Calle 76');
  assert.strictEqual(p.numero, '5517');
  assert.strictEqual(p.entre, '55 y 57');
  assert.strictEqual(p.sinEntre, false);
  assert.strictEqual(p.referencia, 'frente al parque');
});

test('partir: dirección vieja sin «#» NO se inventa un número (Calle 76 no es número 76)', () => {
  const p = partir('Avenida 3');
  assert.strictEqual(p.calle, 'Avenida 3');
  assert.strictEqual(p.numero, '');
  assert.strictEqual(p.sinEntre, true);
  const q = partir('Calle 1 #2');
  assert.strictEqual(q.calle, 'Calle 1');
  assert.strictEqual(q.numero, '2');
});

test('validar: exige calle, número y entre calles (o referencia)', () => {
  const ok = validar({ calle: 'Calle 76', numero: '5517', entre: '55 y 57' });
  assert.strictEqual(ok.ok, true);
  assert.deepStrictEqual({ ...ok.errores }, {});
  assert.strictEqual(ok.direccion, 'Calle 76 #5517 entre 55 y 57');

  assert.ok(validar({}).errores.calle);
  assert.ok(validar({ calle: 'Calle 76' }).errores.numero);
  assert.ok(validar({ calle: 'Calle 76', numero: '5517' }).errores.entre);
});

test('validar: «No las sé» pide una referencia', () => {
  const sinRef = validar({ calle: 'Calle 76', numero: '5517', sinEntre: true });
  assert.strictEqual(sinRef.ok, false);
  assert.ok(sinRef.errores.referencia);
  const conRef = validar({ calle: 'Calle 76', numero: '5517', sinEntre: true, referencia: 'frente al parque' });
  assert.strictEqual(conRef.ok, true);
  assert.strictEqual(conRef.direccion, 'Calle 76 #5517 (frente al parque)');
});

test('validar: un número sin dígitos no cuela (salvo S/N)', () => {
  assert.ok(validar({ calle: 'Calle 76', numero: 'frente', entre: '55 y 57' }).errores.numero);
  assert.strictEqual(validar({ calle: 'Calle 76', numero: 'S/N', entre: '55 y 57' }).ok, true);
});
test('esSinNumero aguanta el punto que pega el móvil («S/N.»)', () => {
  assert.ok(esSinNumero('S/N.'));
  assert.ok(!esSinNumero('S/N 4'));
});

test('partir limpia comas y signos al separar una dirección vieja', () => {
  const p = partir('Calle 76 #5517, entre 55 y 57');
  assert.strictEqual(p.calle, 'Calle 76');
  assert.strictEqual(p.numero, '5517');
  assert.strictEqual(p.entre, '55 y 57');
});

test('validar avisa si la dirección compuesta pasa de 120 y NO se corta en silencio', () => {
  const r = validar({ calle: 'a'.repeat(60), numero: '123', entre: 'b'.repeat(60), referencia: 'c'.repeat(60) });
  assert.strictEqual(r.ok, false);
  assert.ok(r.errores.largo);
  assert.ok(r.direccion.length <= 120);
});
