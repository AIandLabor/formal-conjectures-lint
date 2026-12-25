import FormalConjecturesUtil

/-!
# Twin prime conjecture
-/

namespace TwinPrimes

theorem twin_primes :
    {p : ℕ | p.Prime ∧ (p + 2).Prime}.Infinite := by
  sorry

theorem least_twin_prime : ℕ := answer(sorry)

end TwinPrimes
