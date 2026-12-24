import Link from 'next/link'

export default function NotFound() {
  return (
    <main className='mx-auto grid min-h-dvh max-w-md place-content-center gap-4 p-6 text-center'>
      <h1 className='text-3xl font-extrabold'>Página no encontrada</h1>
      <p className='text-ink-2'>El enlace no existe o está mal escrito.</p>
      <Link href='/' className='btn btn-primary'>Volver al inicio</Link>
    </main>
  )
}
