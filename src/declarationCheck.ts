/**
 * Check declarations against the SHACL shapes declared beside them
 * (`@linked.cm/motion/declaration-check`).
 *
 * A declaration file says what a valid member looks like with its own
 * `sh:NodeShape`s. That is what makes an extension from another package or a
 * project valid or not by the SAME rule as the package's own declarations.
 * This reads those shapes and applies them.
 *
 * Deliberately the core subset declarations use, read straight off the
 * shapes rather than re-stated here: `sh:targetClass`, `sh:property` with an
 * IRI `sh:path`, `sh:minCount`, `sh:maxCount`, `sh:datatype`, `sh:nodeKind`,
 * `sh:class` (following `rdfs:subClassOf`), `sh:in`, `sh:node`, `sh:or` and
 * `sh:xone`. A shape using anything else is refused as unsupported rather
 * than silently passed — a checker that ignores what it cannot read would
 * report conforming for data it never looked at.
 *
 * Records (instance data) are checked by a full SHACL validator; this is for
 * declarations, which are small and structural.
 */
import { Parser, Store } from 'n3';
import type { Term } from 'n3';

const SH = 'http://www.w3.org/ns/shacl#';
const RDF = 'http://www.w3.org/1999/02/22-rdf-syntax-ns#';
const RDFS = 'http://www.w3.org/2000/01/rdf-schema#';
const XSD = 'http://www.w3.org/2001/XMLSchema#';

/** One way a declaration does not fit its shape, said in a sentence. */
export interface DeclarationViolation {
  /** The member that does not fit: an IRI, or `_:` for an inline node. */
  readonly focus: string;
  /** The shape it was checked against. */
  readonly shape: string;
  /** The property, when the problem is one property's. */
  readonly path?: string;
  readonly message: string;
}

/** Parse Turtle sources into one store, as a declaration and its extensions. */
export function declarationStore(...turtles: readonly string[]): Store {
  const store = new Store();
  for (const turtle of turtles) store.addQuads(new Parser().parse(turtle));
  return store;
}

/* The constraint parameters this checker reads; any other `sh:` parameter on
   a shape is refused as unsupported. `sh:name`, `sh:description`, `sh:order`
   and `sh:group` are annotations, not constraints. */
const SUPPORTED = new Set(
  [
    'targetClass',
    'property',
    'path',
    'minCount',
    'maxCount',
    'minInclusive',
    'maxInclusive',
    'datatype',
    'nodeKind',
    'class',
    'in',
    'node',
    'or',
    'xone',
    'name',
    'description',
    'order',
    'group',
  ].map((local) => `${SH}${local}`)
);

/**
 * Every member of every class the shapes in `shapes` target, checked against
 * them. `data` holds the members and everything they refer to (the classes of
 * referenced resources live there too: a check's condition is typed in
 * annotations.ttl). With one store for both, pass it twice.
 */
export function checkDeclarations(
  data: Store,
  shapes: Store = data,
  /** Only these shapes, by IRI — for a file whose other shapes are read by
   *  their own parser. */
  only?: readonly string[]
): readonly DeclarationViolation[] {
  const violations: DeclarationViolation[] = [];
  const objects = (store: Store, subject: Term, predicate: string) =>
    store.getObjects(subject as never, predicate, null);
  const one = (store: Store, subject: Term, predicate: string) =>
    objects(store, subject, predicate)[0];
  const name = (term: Term) =>
    term.termType === 'BlankNode' ? `_:${term.value}` : term.value;

  const list = (store: Store, head: Term | undefined): Term[] => {
    const items: Term[] = [];
    const seen = new Set<string>();
    let at = head;
    while (at && !(at.termType === 'NamedNode' && at.value === `${RDF}nil`)) {
      const id = name(at);
      if (seen.has(id)) {
        violations.push({ focus: id, shape: id, message: 'contains a cyclic RDF list' });
        break;
      }
      seen.add(id);
      const first = one(store, at, `${RDF}first`);
      if (first) items.push(first);
      at = one(store, at, `${RDF}rest`);
    }
    return items;
  };

  const isA = (term: Term, cls: string): boolean => {
    const seen = new Set<string>();
    const climb = (c: string): boolean => {
      if (c === cls) return true;
      if (seen.has(c)) return false;
      seen.add(c);
      return data
        .getObjects(c, `${RDFS}subClassOf`, null)
        .some((parent) => climb(parent.value));
    };
    return objects(data, term, `${RDF}type`).some((type) => climb(type.value));
  };

  const datatypeOf = (term: Term) => {
    if (term.termType !== 'Literal') return undefined;
    const literal = term as Term & { language: string; datatype: { value: string } };
    return literal.language ? `${RDF}langString` : literal.datatype.value;
  };

  const nodeKindHolds = (term: Term, kind: string) => {
    const t = term.termType;
    switch (kind) {
      case `${SH}IRI`:
        return t === 'NamedNode';
      case `${SH}BlankNode`:
        return t === 'BlankNode';
      case `${SH}Literal`:
        return t === 'Literal';
      case `${SH}BlankNodeOrIRI`:
        return t === 'BlankNode' || t === 'NamedNode';
      case `${SH}IRIOrLiteral`:
        return t === 'NamedNode' || t === 'Literal';
      case `${SH}BlankNodeOrLiteral`:
        return t === 'BlankNode' || t === 'Literal';
      default:
        return false;
    }
  };

  const unsupported = (shape: Term) =>
    shapes
      .getQuads(shape as never, null, null, null)
      .map(({ predicate }) => predicate.value)
      .filter((p) => p.startsWith(SH) && !SUPPORTED.has(p));

  const parseCount = (term: Term | undefined, param: string, sayAt: (msg: string) => void): number | undefined => {
    if (!term) return undefined;
    if (!/^\d+$/.test(term.value.trim())) {
      sayAt(`has an invalid ${param} value "${term.value}" (must be a non-negative integer)`);
      return undefined;
    }
    return Number(term.value);
  };

  /** What does not hold of `term` against `shape`; empty when it conforms. */
  const against = (
    term: Term,
    shape: Term,
    focus: string,
    shapeName: string,
    path?: string,
    visiting: ReadonlySet<string> = new Set()
  ): DeclarationViolation[] => {
    const visitKey = `${name(term)}\u0000${name(shape)}`;
    if (visiting.has(visitKey)) return [];
    const nextVisiting = new Set(visiting);
    nextVisiting.add(visitKey);
    const out: DeclarationViolation[] = [];
    const say = (message: string) =>
      out.push({ focus, shape: shapeName, ...(path ? { path } : {}), message });
    for (const parameter of unsupported(shape))
      say(`uses ${parameter.slice(SH.length)}, which this checker cannot read`);

    const datatype = one(shapes, shape, `${SH}datatype`);
    if (datatype && datatypeOf(term) !== datatype.value)
      say(`must be a ${datatype.value.replace(XSD, 'xsd:').replace(RDF, 'rdf:')}`);
    const minInc = one(shapes, shape, `${SH}minInclusive`);
    if (minInc && (term.termType !== 'Literal' || !Number.isFinite(Number(term.value)) || Number(term.value) < Number(minInc.value)))
      say(`must be at least ${minInc.value}`);
    const maxInc = one(shapes, shape, `${SH}maxInclusive`);
    if (maxInc && (term.termType !== 'Literal' || !Number.isFinite(Number(term.value)) || Number(term.value) > Number(maxInc.value)))
      say(`must be at most ${maxInc.value}`);
    const nodeKind = one(shapes, shape, `${SH}nodeKind`);
    if (nodeKind && !nodeKindHolds(term, nodeKind.value))
      say(`must be a ${nodeKind.value.slice(SH.length)}`);
    for (const cls of objects(shapes, shape, `${SH}class`))
      if (!isA(term, cls.value)) say(`must be a ${cls.value}, and ${name(term)} isn't one`);
    const allowed = one(shapes, shape, `${SH}in`);
    if (allowed && !list(shapes, allowed).some((member) => member.equals(term)))
      say(`${name(term)} isn't one of the allowed values`);
    for (const nested of objects(shapes, shape, `${SH}node`)) {
      const inner = against(term, nested, name(term), nested.value, undefined, nextVisiting);
      if (inner.length) out.push(...inner);
    }
    const alternatives = (parameter: 'or' | 'xone') =>
      list(shapes, one(shapes, shape, `${SH}${parameter}`)).map(
        (alternative) => against(term, alternative, focus, shapeName, path, nextVisiting).length === 0
      );
    if (one(shapes, shape, `${SH}or`) && !alternatives('or').some(Boolean))
      say('fits none of the allowed forms');
    if (one(shapes, shape, `${SH}xone`)) {
      const fits = alternatives('xone').filter(Boolean).length;
      if (fits !== 1)
        say(fits === 0 ? 'fits none of the allowed forms' : 'fits more than one form, where exactly one is allowed');
    }

    for (const property of objects(shapes, shape, `${SH}property`)) {
      const pathTerm = one(shapes, property, `${SH}path`);
      if (!pathTerm || pathTerm.termType !== 'NamedNode') {
        say('has a property shape whose path is not a single IRI');
        continue;
      }
      const values = objects(data, term, pathTerm.value);
      const at = pathTerm.value;
      const sayAt = (message: string) =>
        out.push({ focus: name(term), shape: shapeName, path: at, message });
      const min = parseCount(one(shapes, property, `${SH}minCount`), 'sh:minCount', sayAt);
      const max = parseCount(one(shapes, property, `${SH}maxCount`), 'sh:maxCount', sayAt);
      if (min !== undefined && values.length < min)
        sayAt(`needs at least ${min}, and has ${values.length}`);
      if (max !== undefined && values.length > max)
        sayAt(`allows at most ${max}, and has ${values.length}`);
      for (const value of values) out.push(...against(value, property, name(term), shapeName, at, nextVisiting));
    }
    return out;
  };

  /* Check unsupported SHACL parameters across ALL declared shapes up front,
     even when zero members or absent optional properties exist. */
  const checkedShapes = new Set<string>();
  const auditShape = (shape: Term, rootName: string) => {
    const id = name(shape);
    if (checkedShapes.has(id)) return;
    checkedShapes.add(id);
    for (const parameter of unsupported(shape))
      violations.push({
        focus: rootName,
        shape: rootName,
        message: `uses ${parameter.slice(SH.length)}, which this checker cannot read`,
      });
    for (const property of objects(shapes, shape, `${SH}property`)) auditShape(property, rootName);
    for (const nested of objects(shapes, shape, `${SH}node`)) auditShape(nested, rootName);
    for (const param of ['or', 'xone'] as const) {
      const head = one(shapes, shape, `${SH}${param}`);
      if (head) for (const alt of list(shapes, head)) auditShape(alt, rootName);
    }
  };

  for (const shape of shapes.getSubjects(`${RDF}type`, `${SH}NodeShape`, null)) {
    if (only && !only.includes(shape.value)) continue;
    auditShape(shape, shape.value);
    for (const target of objects(shapes, shape, `${SH}targetClass`)) {
      for (const member of data.getSubjects(`${RDF}type`, target.value, null))
        violations.push(...against(member, shape, name(member), shape.value));
    }
  }
  return violations;
}
