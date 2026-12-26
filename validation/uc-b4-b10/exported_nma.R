library(netmeta)
# One row per comparison. The page's estimate is treatment2 - treatment1; netmeta's TE is treat1 - treat2.
studlab <- c("1", "1", "1", "2", "2", "2", "3", "4", "5", "6", "7", "8", "9", "10", "11", "12", "13", "14", "15", "16", "17", "18", "19", "20", "21", "22", "23", "24")
treat1  <- c("A", "A", "C", "B", "B", "C", "A", "A", "A", "A", "A", "A", "A", "A", "A", "A", "A", "A", "A", "A", "A", "A", "A", "A", "B", "B", "C", "C")
treat2  <- c("C", "D", "D", "C", "D", "D", "C", "C", "C", "C", "C", "C", "C", "B", "B", "C", "C", "C", "D", "B", "C", "C", "C", "C", "C", "D", "D", "D")
TE      <- c(-1.051293027, -0.1285275749, 0.9227654521, -0.001244555232, -0.2253332862, -0.224088731, -2.202289286, -0.8703536367, -0.4156485219, -2.779683746, -2.705393275, -2.425187415, -0.4436168741, 0.01596493573, -0.3935045436, -0.3904122683, -0.1063356498, -0.583398287, -3.52251683, -0.6795942142, -0.5396798455, 0.1255050818, 0.2399701616, -0.03895600692, 0.1516845873, -1.043486306, -0.6807246606, 0.4054651081)
seTE    <- c(0.4132432314, 0.4759802505, 0.3997971603, 0.4504069577, 0.3839393458, 0.372299504, 0.1430438652, 0.791093254, 0.1557328979, 1.46984025, 0.6251608188, 1.04225123, 0.5219769085, 0.1699150459, 0.3265754462, 0.168017708, 0.5955996823, 0.2983467283, 1.49699705, 0.4411157965, 0.1401199172, 0.3199924219, 0.1736564341, 0.1873842042, 0.4289752856, 0.448979522, 0.4092393577, 0.7139060413)
nm <- netmeta(TE, seTE, treat1, treat2, studlab, common = FALSE, random = TRUE, method.tau = "DL",
              reference.group = "A", small.values = "undesirable")
forest(nm, reference.group = "A")
set.seed(1)
rk <- rankogram(nm, nsim = 100000)   # simulation; the page gives the exact probabilities this converges to
print(rk); plot(rk)
nc <- netcontrib(nm, method = "shortestpath")
print(nc, digits = 4)
ord <- c("A", "B", "C", "D")
funnel(nm, order = ord, pooled = "random", method.bias = c("Egger", "Begg", "Thompson"))
