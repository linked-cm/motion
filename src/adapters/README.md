# Adapters

Optional adapters for established motion libraries live here, one module per
system (`./adapters/<system>`, exported as `@linked.cm/motion/adapters/<system>`).
Each takes its library as an optional peer dependency, implements
`MotionAdapterModule` from `../runtimeContract.ts`, honours
`MOTION_REDUCED_FLAG` and `REDUCED_MOTION_QUERY`, and ships its
`motion:MotionRuntime` facts in Turtle held to `ontologies/motion-runtimes.ttl`.

An adapter is added only when projects are measured to use its library
(`scanProjectMotion`), and only after its licence is checked. Its module
imports only the contract; the library is imported by the page script it
writes, never by the package, and nothing else here imports the adapter
(`tests/exportIsolation.test.ts`).

- `motion.ts`: Motion (motion.dev, also `framer-motion`; MIT). Keyed frames on
  every start, the pointer follower, and the change between two layouts by
  layout projection. Size measured: `tests/motionAdapterSize.test.ts`.
